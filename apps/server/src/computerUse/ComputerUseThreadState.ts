import { type ThreadId, TurnId } from "@t3tools/contracts/baseSchemas";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";

export interface ComputerUseTurnContext {
  readonly title: string;
  readonly turnId: TurnId;
  readonly provider: ProviderDriverKind;
  readonly fullAccess: boolean;
}
const LIVE_SESSION_STATUSES: ReadonlySet<string> = new Set(["ready", "running", "waiting"]);

/** The computer gate reads current v2 ownership, never a provider's claimed thread or run. */
export class ComputerUseThreadState extends Context.Service<
  ComputerUseThreadState,
  {
    readonly running: (caller: {
      readonly threadId: ThreadId;
      readonly providerInstanceId: ProviderInstanceId;
    }) => Effect.Effect<ComputerUseTurnContext | undefined>;
    readonly activeTurn: (threadId: ThreadId) => Effect.Effect<TurnId | undefined>;
  }
>()("t3/computerUse/ComputerUseThreadState") {}

export const layer = Layer.effect(
  ComputerUseThreadState,
  Effect.gen(function* () {
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    return ComputerUseThreadState.of({
      running: Effect.fn("ComputerUseThreadState.running")(
        function* (caller) {
          const context = yield* projections.getThreadProviderContext(
            caller.threadId,
            caller.providerInstanceId,
          );
          const { run, providerThread } = yield* projections.getRunningTurnContext(caller.threadId);
          const thread = context.thread;
          if (
            thread.archivedAt !== null ||
            thread.deletedAt !== null ||
            run?.status !== "running" ||
            run.providerInstanceId !== caller.providerInstanceId ||
            providerThread?.providerInstanceId !== caller.providerInstanceId
          )
            return undefined;
          const session = context.providerSessions.find(
            (candidate) => candidate.id === providerThread.providerSessionId,
          );
          if (
            session === undefined ||
            session.providerInstanceId !== caller.providerInstanceId ||
            // A Claude session stays "ready" while its turn runs; the run is what reports running.
            !LIVE_SESSION_STATUSES.has(session.status)
          )
            return undefined;
          return {
            title: thread.title,
            turnId: TurnId.make(run.id),
            provider: session.driver,
            // A newly loosened thread setting must not upgrade an already running provider turn.
            fullAccess:
              thread.runtimeMode === "full-access" && run.viewcodeRuntimeMode === "full-access",
          };
        },
        Effect.orElseSucceed(() => undefined),
      ),
      activeTurn: Effect.fn("ComputerUseThreadState.activeTurn")((threadId) =>
        projections.getRunningTurnContext(threadId).pipe(
          Effect.map(({ run }) => (run === undefined ? undefined : TurnId.make(run.id))),
          Effect.orElseSucceed(() => undefined),
        ),
      ),
    });
  }),
);
