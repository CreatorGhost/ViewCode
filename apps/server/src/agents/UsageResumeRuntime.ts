import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type {
  OrchestrationV2DomainEvent,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { OrchestrationThreadActivity } from "@t3tools/contracts/viewcodeActivity";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ActivityStore from "../review/ReviewActivityStoreV2.ts";
import type { RateLimitSignal } from "./usageResetTime.ts";

export interface UsageResumeThread {
  readonly id: ThreadId;
  readonly modelSelection: ModelSelection;
  readonly providerInstanceId: ProviderInstanceId;
  readonly archived: boolean;
  readonly child: boolean;
}

export type UsageResumeEvent =
  | {
      readonly type: "failed";
      readonly threadId: ThreadId;
      readonly error: string;
      readonly request?: string;
      readonly recorded?: RateLimitSignal;
      readonly usageLimit?: boolean;
    }
  | { readonly type: "ready"; readonly threadId: ThreadId; readonly runId?: string }
  | { readonly type: "signal"; readonly threadId: ThreadId; readonly detail: unknown }
  | {
      readonly type: "turn-start";
      readonly threadId: ThreadId;
      readonly messageId: string;
      readonly runId?: string;
      /** Started by something other than the user's own message: a child's result, a merge wake, a scheduled task. */
      readonly automatic?: boolean;
    }
  | { readonly type: "model"; readonly threadId: ThreadId; readonly modelSelection: ModelSelection }
  | { readonly type: "removed"; readonly threadId: ThreadId };

/** The scheduler sees durable v2 state through this boundary; it has no v1 event dependency. */
export class UsageResumeRuntime extends Context.Service<
  UsageResumeRuntime,
  {
    readonly getThread: (threadId: ThreadId) => Effect.Effect<UsageResumeThread | undefined>;
    readonly append: (activity: {
      readonly threadId: ThreadId;
      readonly activity: OrchestrationThreadActivity;
      readonly commandId: import("@t3tools/contracts/baseSchemas").CommandId;
    }) => Effect.Effect<void>;
    readonly events: Effect.Effect<Stream.Stream<UsageResumeEvent>, never, Scope.Scope>;
    /**
     * What the thread's next turn runs on; the orchestrator plans the handoff. False when the
     * change was refused, as it is while the session still runs background work it would end.
     */
    readonly setModelSelection: (input: {
      readonly threadId: ThreadId;
      readonly modelSelection: ModelSelection;
      readonly commandId: import("@t3tools/contracts/baseSchemas").CommandId;
    }) => Effect.Effect<boolean>;
  }
>()("t3/agents/UsageResumeRuntime") {}

function usageResumeEvents(
  event: OrchestrationV2DomainEvent,
  shell?: OrchestrationV2ThreadShell | null,
): ReadonlyArray<UsageResumeEvent> {
  switch (event.type) {
    case "run.updated": {
      if (event.payload.status === "completed")
        return [{ type: "ready", threadId: event.threadId, runId: event.payload.id }];
      if (event.payload.status !== "failed" || !shell?.lastError) return [];
      const reset = shell.usageLimitResetAt ? Date.parse(shell.usageLimitResetAt) : NaN;
      return [
        {
          type: "failed",
          threadId: event.threadId,
          error: shell.lastError,
          request: event.payload.id,
          usageLimit: shell.lastErrorClass === "usage_limit",
          ...(Number.isFinite(reset) ? { recorded: { resetsAt: reset, windows: [] } } : {}),
        },
      ];
    }
    case "thread.model-selection-updated":
    case "thread.provider-switched":
      return [
        { type: "model", threadId: event.threadId, modelSelection: event.payload.modelSelection },
      ];
    case "thread.archived":
    case "thread.deleted":
      return [{ type: "removed", threadId: event.threadId }];
    default:
      return [];
  }
}

type RunCreated = Extract<OrchestrationV2DomainEvent, { readonly type: "run.created" }>;

/**
 * A run is created just before the message that started it is written, so its turn-start waits
 * for that message to say who sent it. Anything else from the run first means no message is coming.
 */
function turnStartReader() {
  const waiting = new Map<string, RunCreated>();
  const start = (run: RunCreated, automatic: boolean): UsageResumeEvent => ({
    type: "turn-start",
    threadId: run.threadId,
    messageId: run.payload.userMessageId,
    runId: run.payload.id,
    ...(automatic ? { automatic } : {}),
  });
  return (event: OrchestrationV2DomainEvent): ReadonlyArray<UsageResumeEvent> | null => {
    if (event.type === "run.created") {
      const earlier = [...waiting.values()].filter((run) => run.threadId === event.threadId);
      for (const run of earlier) waiting.delete(run.payload.userMessageId);
      waiting.set(event.payload.userMessageId, event);
      return earlier.map((run) => start(run, false));
    }
    if (event.type === "message.updated") {
      const run = waiting.get(event.payload.id);
      if (run === undefined) return [];
      waiting.delete(event.payload.id);
      const { payload: message } = event;
      return [
        start(
          run,
          message.createdBy !== "user" ||
            message.senderThreadId !== undefined ||
            message.scheduledTaskId !== undefined,
        ),
      ];
    }
    if (event.type === "run.updated") {
      const run = waiting.get(event.payload.userMessageId);
      if (run?.payload.id !== event.payload.id) return null;
      waiting.delete(event.payload.userMessageId);
      return [start(run, false)];
    }
    return null;
  };
}

export const layer = Layer.effect(
  UsageResumeRuntime,
  Effect.gen(function* () {
    const threads = yield* ThreadManagement.ThreadManagementService;
    const activity = yield* ActivityStore.ReviewActivityStoreV2;
    return UsageResumeRuntime.of({
      getThread: Effect.fn("UsageResumeRuntime.getThread")((threadId) =>
        threads.getThreadShell(threadId).pipe(
          Effect.map((shell) =>
            shell === null
              ? undefined
              : {
                  id: shell.id,
                  modelSelection: shell.modelSelection,
                  providerInstanceId: shell.providerInstanceId,
                  archived: shell.archivedAt !== null || shell.deletedAt !== null,
                  child:
                    shell.lineage.relationshipToParent === "subagent" ||
                    (shell.parentThreadId != null &&
                      shell.kind !== "sidechat" &&
                      shell.lineage.relationshipToParent === null),
                },
          ),
          Effect.orElseSucceed(() => undefined),
        ),
      ),
      append: Effect.fn("UsageResumeRuntime.append")((input) =>
        activity.append(input).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Could not record usage resume activity.", {
              threadId: input.threadId,
              cause,
            }),
          ),
        ),
      ),
      setModelSelection: Effect.fn("UsageResumeRuntime.setModelSelection")((input) =>
        threads
          .dispatch({
            type: "thread.model-selection.set",
            commandId: input.commandId,
            threadId: input.threadId,
            modelSelection: input.modelSelection,
            keepBackgroundWork: true,
          })
          .pipe(
            Effect.as(true),
            Effect.catchCause((cause) =>
              Effect.logWarning("Could not switch the thread's account.", {
                threadId: input.threadId,
                cause,
              }).pipe(Effect.as(false)),
            ),
          ),
      ),
      events: Effect.sync(() => {
        const turnStarts = turnStartReader();
        return threads.streamDomainEvents.pipe(
          Stream.mapEffect((event) => {
            const started = turnStarts(event) ?? [];
            return (
              event.type === "run.updated" && event.payload.status === "failed"
                ? threads.getThreadShell(event.threadId).pipe(
                    Effect.map((shell) => usageResumeEvents(event, shell)),
                    Effect.orElseSucceed(() => []),
                  )
                : Effect.succeed(usageResumeEvents(event))
            ).pipe(Effect.map((events) => [...started, ...events]));
          }),
          Stream.flatMap(Stream.fromIterable),
          Stream.catchCause((cause) =>
            Stream.fromEffect(
              Effect.logWarning("Usage resume event stream stopped.", { cause }),
            ).pipe(Stream.drain),
          ),
        );
      }),
    });
  }),
);
