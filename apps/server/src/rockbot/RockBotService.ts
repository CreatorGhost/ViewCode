import { CommandId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestrationDispatchCommandError } from "@t3tools/contracts/orchestrationDispatch";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import type { RockBotOpenInput } from "@t3tools/contracts/rockbot";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";

/** The first chat's id, so two clients opening RockBot at once get the same thread. */
const ROCKBOT_THREAD_ID = ThreadId.make("rockbot");

/** RockBot starts on the model of the work the user touched last. */
export function latestModelSource(
  threads: ReadonlyArray<OrchestrationV2ThreadShell>,
): OrchestrationV2ThreadShell | null {
  return (
    threads
      .filter((thread) => thread.kind !== "orchestrator" && thread.deletedAt === null)
      .toSorted(
        (left, right) =>
          DateTime.toEpochMillis(right.updatedAt) - DateTime.toEpochMillis(left.updatedAt),
      )[0] ?? null
  );
}

/**
 * The chat `open` should land on, or null to create one: the latest chat, or for a
 * new chat one the user has not written in yet, so repeated New chat clicks leave
 * no trail of empty chats. `active` is newest first.
 */
export function pickRockBotChat(
  active: ReadonlyArray<OrchestrationV2ThreadShell>,
  newChat: boolean,
): ThreadId | null {
  const chats = active.filter((thread) => thread.kind === "orchestrator");
  const chat = newChat
    ? chats.find((thread) => thread.latestUserMessageAt === null && thread.latestRunId === null)
    : chats[0];
  return chat?.id ?? null;
}

/**
 * Why a client command may not make or unmake RockBot, or null when it may run.
 * Only `RockBotService.open` creates RockBot, and its send gate keys off the kind,
 * so a client must not set `orchestrator` or change it away.
 */
export function refusedRockBotKindChange(
  command: { readonly type: string; readonly kind?: string | null | undefined },
  currentKind: string | null | undefined,
): string | null {
  if (
    command.type !== "thread.create" &&
    command.type !== "thread.fork" &&
    command.type !== "thread.metadata.update"
  )
    return null;
  if (command.kind === "orchestrator")
    return "Open RockBot from its button; it cannot be made from another thread.";
  if (command.kind !== undefined && currentKind === "orchestrator") return "RockBot stays RockBot.";
  return null;
}

export class RockBotService extends Context.Service<
  RockBotService,
  {
    readonly open: (
      input: RockBotOpenInput,
    ) => Effect.Effect<{ readonly threadId: ThreadId }, OrchestrationDispatchCommandError>;
  }
>()("t3/rockbot/RockBotService") {}

const dispatchError = (message: string) => (cause: unknown) =>
  new OrchestrationDispatchCommandError({ message, cause });

const make = Effect.gen(function* () {
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const folders = yield* ManagedProjectFolders.ManagedProjectFolders;
  const random = yield* SecureRandom.SecureRandom;
  const uuid = random
    .uuidV4()
    .pipe(Effect.mapError(dispatchError("Could not make an id for RockBot.")));

  const open = Effect.fn("RockBotService.open")(function* (input: RockBotOpenInput) {
    // The shell snapshot, as list entries no longer carry the shell fields read below.
    const active = yield* threads.getShellSnapshot().pipe(
      Effect.map((snapshot) =>
        snapshot.threads
          .filter((thread) => thread.archivedAt === null && thread.deletedAt === null)
          .toSorted(
            (left, right) =>
              DateTime.toEpochMillis(right.updatedAt) - DateTime.toEpochMillis(left.updatedAt),
          ),
      ),
      Effect.mapError(dispatchError("Could not list threads to find RockBot.")),
    );
    const existing = pickRockBotChat(active, input.newChat === true);
    if (existing !== null) return { threadId: existing };

    // Archived and deleted chats stay history; only the first chat takes the shared id.
    const reserved = yield* threads
      .getThreadShell(ROCKBOT_THREAD_ID)
      .pipe(Effect.mapError(dispatchError("Could not read the RockBot thread.")));

    const source = latestModelSource(active);
    if (source === null) {
      return yield* new OrchestrationDispatchCommandError({
        message: "Start any thread first, so RockBot knows which model to use.",
      });
    }
    // Scratch keeps RockBot's own files out of every repository; a data dir inside a
    // checkout (a dev worktree) has no Scratch, so it borrows the latest project.
    const projectId = yield* folders.ensureScratchProject.pipe(
      Effect.map((scratch) => scratch.projectId),
      Effect.orElseSucceed(() => source.projectId),
    );
    const threadId =
      reserved === null ? ROCKBOT_THREAD_ID : ThreadId.make(`rockbot:${yield* uuid}`);
    yield* threads
      .dispatch({
        type: "thread.create",
        commandId: CommandId.make(`rockbot-create:${threadId}`),
        threadId,
        projectId,
        // The first message renames it, as with any thread.
        title: "New chat",
        kind: "orchestrator",
        modelSelection: source.modelSelection,
        // It only reads; its sends to other threads wait for the user's Send.
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        createdBy: "user",
        creationSource: input.creationSource ?? "web",
      })
      .pipe(Effect.mapError(dispatchError("Could not create RockBot.")));
    return { threadId };
  });

  return RockBotService.of({ open });
});

export const layer = Layer.effect(RockBotService, make);
