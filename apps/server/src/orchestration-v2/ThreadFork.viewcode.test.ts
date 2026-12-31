import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  GuestShareId,
  MessageId,
  ProjectId,
  ProviderThreadId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2AppThread } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { ClaudeProviderCapabilities } from "./Adapters/ClaudeAdapterSupport.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as EventSink from "./EventSink.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import { encodeThreadHistoryCursor } from "./threadHistoryPaging.ts";

// ViewCode guards for thread forks: a side chat of a parent still in its first turn, and a
// fork from one exact user message (`viewcodeMessageFork`).

const sourceOnlyState = (now: DateTime.Utc) => ({
  guestShare: {
    id: GuestShareId.make("source-share"),
    host: "guest.example.test",
    createdAt: DateTime.formatIso(now),
    expiresAt: DateTime.formatIso(now),
    guestName: null,
    messages: [],
  },
  pinnedAt: now,
  rollbackRequestId: CommandId.make("source-rollback"),
});
const assertNoSourceOnlyState = (thread: OrchestrationV2AppThread) => {
  assert.isNull(thread.guestShare);
  assert.isNull(thread.pinnedAt);
  assert.isUndefined(thread.rollbackRequestId);
  assert.isNull(thread.limitRecovery);
};

const forkCases = (["codex", "claudeAgent"] as const).map((driverName) => {
  const driver = ProviderDriverKind.make(driverName);
  const instanceId = ProviderInstanceId.make(driver);
  const modelSelection = { instanceId, model: "test-model" };
  const adapter: ProviderAdapter.ProviderAdapter["Service"] = {
    instanceId,
    driver,
    getCapabilities: () =>
      Effect.succeed(driver === "codex" ? CodexProviderCapabilities : ClaudeProviderCapabilities),
    planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
    openSession: () => Effect.die("Execution is paused after dispatch for handoff inspection"),
  };
  const layer = ProviderReplayHarness.layerWithRegistry(
    { name: `viewcode-fork-${driver}` },
    ProviderAdapterRegistry.layerFromAdapters([adapter]),
    { runEffectWorker: false },
  );
  return { driver, instanceId, modelSelection, layer };
});

it.effect(
  "bootstraps a first-turn side chat from bounded parent messages while ordinary forks still require a stable run",
  () =>
    Effect.gen(function* () {
      const { layer, instanceId, modelSelection } = forkCases[0]!;
      yield* Effect.gen(function* () {
        const orchestrator = yield* Orchestrator.OrchestratorV2;
        const eventSink = yield* EventSink.EventSinkV2;
        const now = yield* DateTime.now;
        const sourceThreadId = ThreadId.make("sidechat-bootstrap-parent");
        const targetThreadId = ThreadId.make("sidechat-bootstrap-child");
        yield* orchestrator.dispatch({
          type: "thread.create",
          commandId: CommandId.make("sidechat-parent:create"),
          threadId: sourceThreadId,
          projectId: ProjectId.make("sidechat-project"),
          title: "Parent",
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });
        for (const [ordinal, role] of (["user", "assistant"] as const).entries()) {
          yield* eventSink.write({
            events: [
              {
                type: "turn-item.updated",
                id: EventId.make(`sidechat:parent:${role}`),
                threadId: sourceThreadId,
                occurredAt: now,
                payload: {
                  id: TurnItemId.make(`sidechat:item:${role}`),
                  threadId: sourceThreadId,
                  runId: null,
                  nodeId: null,
                  providerThreadId: null,
                  providerTurnId: null,
                  nativeItemRef: null,
                  parentItemId: null,
                  ordinal: ordinal + 1,
                  status: "completed",
                  title: null,
                  startedAt: now,
                  completedAt: now,
                  updatedAt: now,
                  ...(role === "user"
                    ? {
                        type: "user_message" as const,
                        createdBy: "user" as const,
                        creationSource: "web" as const,
                        inputIntent: "turn_start" as const,
                        messageId: MessageId.make("source-user"),
                        text: "PARENT_CONTEXT_MARKER",
                        attachments: [],
                      }
                    : {
                        type: "assistant_message" as const,
                        text: "Parent is still working",
                        messageId: MessageId.make("source-assistant"),
                        streaming: false,
                      }),
                },
              },
            ],
          });
        }
        const parent = (yield* orchestrator.getThreadProjection(sourceThreadId)).thread;
        yield* eventSink.write({
          events: [
            {
              type: "thread.created",
              id: EventId.make("sidechat:parent:source-only"),
              threadId: sourceThreadId,
              occurredAt: now,
              payload: { ...parent, ...sourceOnlyState(now) },
            },
          ],
        });
        const rejected = yield* orchestrator
          .dispatch({
            type: "thread.fork",
            commandId: CommandId.make("ordinary-unstable-fork"),
            sourceThreadId,
            targetThreadId,
            sourcePoint: { type: "latest_stable" },
            createdBy: "user",
            creationSource: "web",
          })
          .pipe(Effect.flip);
        assert.equal(rejected._tag, "OrchestratorDispatchError");
        yield* orchestrator.dispatch({
          type: "thread.fork",
          kind: "sidechat",
          commandId: CommandId.make("sidechat-fork"),
          sourceThreadId,
          targetThreadId,
          sourcePoint: { type: "latest_stable" },
          createdBy: "user",
          creationSource: "web",
        });
        yield* orchestrator.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make("sidechat-question"),
          threadId: targetThreadId,
          messageId: MessageId.make("sidechat-question"),
          text: "What does that mean?",
          attachments: [],
          dispatchMode: { type: "start_immediately" },
          modelSelection,
          createdBy: "user",
          creationSource: "web",
        });
        const target = yield* orchestrator.getThreadProjection(targetThreadId);
        assert.equal(target.thread.kind, "sidechat");
        assertNoSourceOnlyState(target.thread);
        assert.equal(target.thread.lineage.parentThreadId, sourceThreadId);
        assert.isNull(target.thread.forkedFrom);
        assert.lengthOf(target.contextHandoffs, 1);
        assert.include(target.contextHandoffs[0]!.summaryText, "Parent conversation snapshot");
        assert.include(
          target.contextHandoffs[0]!.history!.messages.map((message) => message.text).join("\n"),
          "PARENT_CONTEXT_MARKER",
        );
        assert.lengthOf(
          target.turnItems.filter((item) => item.type === "user_message"),
          1,
        );
        assert.equal(target.thread.providerInstanceId, instanceId);
        // No fork transfer names a bootstrapped side chat, so only its lineage ties it to the parent.
        // Archive, unarchive and delete of the parent must all still take it along.
        yield* orchestrator.dispatch({
          type: "thread.archive",
          commandId: CommandId.make("sidechat-parent:archive"),
          threadId: sourceThreadId,
        });
        assert.isNotNull(
          (yield* orchestrator.getThreadProjection(targetThreadId)).thread.archivedAt,
        );
        yield* orchestrator.dispatch({
          type: "thread.unarchive",
          commandId: CommandId.make("sidechat-parent:unarchive"),
          threadId: sourceThreadId,
        });
        assert.isNull((yield* orchestrator.getThreadProjection(targetThreadId)).thread.archivedAt);
        yield* orchestrator.dispatch({
          type: "thread.delete",
          commandId: CommandId.make("sidechat-parent:delete"),
          threadId: sourceThreadId,
        });
        assert.isNotNull(
          (yield* orchestrator.getThreadProjection(targetThreadId)).thread.deletedAt,
        );
      }).pipe(Effect.provide(layer));
    }),
);

it.effect.each([
  { driver: "codex", imported: false },
  { driver: "claudeAgent", imported: false },
  { driver: "codex", imported: true },
  { driver: "claudeAgent", imported: true },
])(
  "copies an exact immutable $driver user prefix (imported=$imported) into full, paged and portable history",
  ({ driver, imported }) =>
    Effect.gen(function* () {
      const testCase = forkCases.find((entry) => entry.driver === driver)!;
      yield* Effect.gen(function* () {
        const orchestrator = yield* Orchestrator.OrchestratorV2;
        const eventSink = yield* EventSink.EventSinkV2;
        const store = orchestrator;
        const now = yield* DateTime.now;
        const sourceThreadId = ThreadId.make("exact-source");
        const targetThreadId = ThreadId.make("exact-target");
        const runId = RunId.make("exact-run");
        const sourceProviderThreadId = ProviderThreadId.make("exact-native");
        yield* orchestrator.dispatch({
          type: "thread.create",
          commandId: CommandId.make("exact-create"),
          threadId: sourceThreadId,
          projectId: ProjectId.make("exact-project"),
          title: "Source",
          modelSelection: testCase.modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });
        const sourceThread = (yield* store.getThreadProjection(sourceThreadId)).thread;
        // State that belongs to the source alone: its guest invite must not open the fork.
        yield* eventSink.write({
          events: [
            {
              type: "thread.created",
              id: EventId.make("exact-imported"),
              threadId: sourceThreadId,
              occurredAt: now,
              payload: {
                ...sourceThread,
                ...(imported ? { historyOrigin: "v1_import" as const } : {}),
                ...sourceOnlyState(now),
              },
            },
          ],
        });
        if (!imported)
          yield* eventSink.write({
            events: [
              {
                type: "provider-thread.updated",
                id: EventId.make("exact-provider"),
                threadId: sourceThreadId,
                occurredAt: now,
                payload: {
                  id: sourceProviderThreadId,
                  driver: testCase.driver,
                  providerInstanceId: testCase.instanceId,
                  providerSessionId: null,
                  appThreadId: sourceThreadId,
                  ownerNodeId: null,
                  nativeThreadRef: {
                    driver: testCase.driver,
                    nativeId: "strong-exact-source",
                    strength: "strong",
                  },
                  nativeConversationHeadRef: null,
                  status: "not_loaded",
                  firstRunOrdinal: 1,
                  lastRunOrdinal: 1,
                  handoffIds: [],
                  forkedFrom: null,
                  createdAt: now,
                  updatedAt: now,
                },
              },
              {
                type: "run.created",
                id: EventId.make("exact-run-created"),
                threadId: sourceThreadId,
                runId,
                occurredAt: now,
                payload: {
                  id: runId,
                  threadId: sourceThreadId,
                  ordinal: 1,
                  providerInstanceId: testCase.instanceId,
                  modelSelection: testCase.modelSelection,
                  providerThreadId: sourceProviderThreadId,
                  userMessageId: MessageId.make("selected-user"),
                  rootNodeId: null,
                  activeAttemptId: null,
                  status: "completed",
                  queuePosition: null,
                  requestedAt: now,
                  startedAt: now,
                  completedAt: now,
                  checkpointId: null,
                  contextHandoffId: null,
                },
              },
            ],
          });
        // More than 100 copied rows exercise ordering against the first new run's native ordinal.
        for (let ordinal = 1; ordinal <= 124; ordinal++) {
          const isUser = ordinal % 2 === 1;
          const selected = ordinal === 121;
          yield* eventSink.write({
            events: [
              {
                type: "turn-item.updated",
                id: EventId.make(`exact-item-${ordinal}`),
                threadId: sourceThreadId,
                occurredAt: now,
                payload: {
                  id: TurnItemId.make(`exact-item-${ordinal}`),
                  threadId: sourceThreadId,
                  runId: imported ? null : runId,
                  nodeId: null,
                  providerThreadId: imported ? null : sourceProviderThreadId,
                  providerTurnId: null,
                  nativeItemRef: null,
                  parentItemId: null,
                  ordinal,
                  status: "completed",
                  title: null,
                  startedAt: now,
                  completedAt: now,
                  updatedAt: now,
                  ...(isUser
                    ? {
                        type: "user_message" as const,
                        messageId: MessageId.make(
                          selected ? "selected-user" : `exact-message-${ordinal}`,
                        ),
                        createdBy: "user" as const,
                        creationSource: "web" as const,
                        inputIntent: "turn_start" as const,
                        text: selected
                          ? "SELECTED_USER"
                          : ordinal > 121
                            ? "FORBIDDEN_LATER_USER"
                            : `prefix-${ordinal}`,
                        attachments: [],
                      }
                    : {
                        type: "assistant_message" as const,
                        messageId: MessageId.make(`exact-message-${ordinal}`),
                        text: ordinal > 121 ? "FORBIDDEN_ASSISTANT_REPLY" : `prefix-${ordinal}`,
                        streaming: false,
                      }),
                },
              },
            ],
          });
        }
        const fork = (id: string, messageId: string) =>
          orchestrator.dispatch({
            type: "thread.fork",
            commandId: CommandId.make(id),
            sourceThreadId,
            targetThreadId,
            sourcePoint: { type: "latest_stable" },
            sourceMessageId: MessageId.make(messageId),
            createdBy: "user",
            creationSource: "web",
          });
        for (const [id, messageId] of [
          ["missing", "missing"],
          ["assistant", "exact-message-122"],
        ]) {
          const error = yield* fork(id!, messageId!).pipe(Effect.flip);
          assert.equal(error._tag, "OrchestratorDispatchError");
          assert.isNull(yield* store.getThreadShell(targetThreadId));
        }
        if (!imported) {
          const originalRun = (yield* store.getThreadProjection(sourceThreadId)).runs[0]!;
          for (const status of ["running", "queued", "rolled_back"] as const) {
            yield* eventSink.write({
              events: [
                {
                  type: "run.updated",
                  id: EventId.make(`exact-unsafe-${status}`),
                  threadId: sourceThreadId,
                  runId,
                  occurredAt: now,
                  payload: { ...originalRun, status },
                },
              ],
            });
            const error = yield* fork(`unsafe-${status}`, "selected-user").pipe(Effect.flip);
            assert.equal(error._tag, "OrchestratorDispatchError");
            assert.isNull(yield* store.getThreadShell(targetThreadId));
          }
          yield* eventSink.write({
            events: [
              {
                type: "run.updated",
                id: EventId.make("exact-stable-again"),
                threadId: sourceThreadId,
                runId,
                occurredAt: now,
                payload: originalRun,
              },
            ],
          });
        }
        const foreignThreadId = ThreadId.make("exact-other-project");
        yield* orchestrator.dispatch({
          type: "thread.create",
          commandId: CommandId.make("exact-create-other-project"),
          threadId: foreignThreadId,
          projectId: ProjectId.make("foreign-project"),
          title: "Other project",
          modelSelection: testCase.modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });
        const crossProject = yield* orchestrator
          .dispatch({
            type: "thread.fork",
            commandId: CommandId.make("exact-cross-project"),
            sourceThreadId,
            targetThreadId: foreignThreadId,
            sourcePoint: { type: "latest_stable" },
            sourceMessageId: MessageId.make("selected-user"),
            createdBy: "user",
            creationSource: "web",
          })
          .pipe(Effect.flip);
        assert.equal(crossProject._tag, "OrchestratorThreadAlreadyExistsError");
        assert.equal(
          (yield* store.getThreadProjection(foreignThreadId)).thread.projectId,
          "foreign-project",
        );
        // A deleted target is still owned data, even though it is absent from the shell.
        yield* eventSink.write({
          events: [
            {
              id: EventId.make("foreign-retained-message"),
              type: "message.updated",
              threadId: foreignThreadId,
              occurredAt: now,
              payload: {
                id: MessageId.make("foreign-retained-message"),
                threadId: foreignThreadId,
                role: "user",
                text: "RETAINED_OTHER_PROJECT_DATA",
                attachments: [],
                runId: null,
                nodeId: null,
                createdBy: "user",
                creationSource: "web",
                createdAt: now,
                updatedAt: now,
                streaming: false,
              },
            },
          ],
        });
        yield* orchestrator.dispatch({
          type: "thread.delete",
          commandId: CommandId.make("delete-owned-target"),
          threadId: foreignThreadId,
        });
        const tombstoneBefore = yield* store.getThreadProjection(foreignThreadId);
        assert.isNotNull(tombstoneBefore.thread.deletedAt);
        assert.isNull(yield* store.getThreadShell(foreignThreadId));
        const deletedTargetResult = yield* Effect.exit(
          orchestrator.dispatch({
            type: "thread.fork",
            commandId: CommandId.make("exact-deleted-target"),
            sourceThreadId,
            targetThreadId: foreignThreadId,
            sourcePoint: { type: "latest_stable" },
            sourceMessageId: MessageId.make("selected-user"),
            createdBy: "user",
            creationSource: "web",
          }),
        );
        assert.equal(deletedTargetResult._tag, "Failure");
        assert.deepEqual(yield* store.getThreadProjection(foreignThreadId), tombstoneBefore);

        yield* fork("exact-fork", "selected-user");
        const target = yield* store.getThreadProjection(targetThreadId);
        assert.equal(
          target.thread.historyOrigin,
          imported ? "v1_import" : sourceThread.historyOrigin,
        );
        assert.equal(target.thread.viewcodeMessageFork?.messageId, "selected-user");
        assertNoSourceOnlyState(target.thread);
        assert.isNull(target.thread.forkedFrom);
        assert.lengthOf(target.messages, 121);
        assert.lengthOf(target.visibleTurnItems, 121);
        assert.equal(target.contextTransfers[0]?.sourcePoint.messageId, "selected-user");
        assert.equal(target.contextTransfers[0]?.sourcePoint.turnItemId, "exact-item-121");
        assert.notInclude(JSON.stringify(target), "FORBIDDEN_");
        // Built in the test's scope: a store provided only to the lookup closes its database.
        const replayStore = Context.get(
          yield* Layer.build(
            Layer.fresh(
              ProjectionStore.layer.pipe(
                Layer.provide(NodeCrypto.layer),
                Layer.provide(SqlitePersistence.layerMemory),
              ),
            ),
          ),
          ProjectionStore.ProjectionStoreV2,
        );
        yield* eventSink
          .readByCommandId({ commandId: CommandId.make("exact-fork") })
          .pipe(Stream.runForEach((stored) => replayStore.apply(stored.event)));
        const replayed = yield* replayStore.getThreadProjection(targetThreadId);
        assert.deepEqual(replayed.thread, target.thread);
        assert.deepEqual(replayed.visibleTurnItems, target.visibleTurnItems);
        assert.deepEqual(replayed.contextTransfers, target.contextTransfers);
        const historyPage = yield* store.getThreadHistoryPage(
          targetThreadId,
          encodeThreadHistoryCursor({
            snapshotSequence: 0,
            sourceThreadId: targetThreadId,
            sourceItemId: target.turnItems[100]!.id,
            position: 100,
          }),
        );
        assert.isNotEmpty(historyPage.items);
        assert.notInclude(JSON.stringify(historyPage), "FORBIDDEN_");
        const page = yield* store.getTimelinePage(targetThreadId, {
          view: "messages",
          limit: 20,
          afterPosition: 100,
        });
        assert.equal(page.totalItems, 121);
        assert.equal(page.items.at(-1)?.item.type, "user_message");
        assert.notInclude(JSON.stringify(page), "FORBIDDEN_");
        const bounded = yield* store.getThreadSnapshotWindow(targetThreadId, { rowLimit: 20 });
        assert.equal(
          bounded.projection.visibleTurnItems.at(-1)?.item.id,
          target.visibleTurnItems.at(-1)?.item.id,
        );
        assert.notInclude(JSON.stringify(bounded), "FORBIDDEN_");
        const older = yield* store.getThreadSnapshotWindow(targetThreadId, {
          rowLimit: 20,
          anchorItemId: target.turnItems[50]!.id,
        });
        assert.equal(older.projection.visibleTurnItems.at(-1)?.item.id, target.turnItems[50]!.id);
        // Source edits after fork creation cannot change its visible or portable prefix.
        const selectedSource = (yield* store.getThreadProjection(sourceThreadId)).turnItems.find(
          (item) => item.id === "exact-item-121",
        )!;
        yield* eventSink.write({
          events: [
            {
              type: "turn-item.updated",
              id: EventId.make("exact-source-edited"),
              threadId: sourceThreadId,
              occurredAt: now,
              payload: {
                ...selectedSource,
                ...(selectedSource.type === "user_message"
                  ? { text: "FORBIDDEN_SOURCE_EDIT" }
                  : {}),
              },
            },
          ],
        });
        yield* orchestrator.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make("exact-continue"),
          threadId: targetThreadId,
          messageId: MessageId.make("exact-followup"),
          text: "Continue the selected user request",
          attachments: [],
          modelSelection: testCase.modelSelection,
          dispatchMode: { type: "start_immediately" },
          createdBy: "user",
          creationSource: "web",
        });
        const continued = yield* store.getThreadProjection(targetThreadId);
        assert.equal(continued.contextTransfers[0]?.resolution?.strategy, "portable_context");
        assert.isNull(continued.providerThreads[0]?.forkedFrom);
        assert.lengthOf(continued.contextHandoffs, 1);
        const context = JSON.stringify(continued.contextHandoffs);
        assert.include(context, "SELECTED_USER");
        assert.notInclude(context, "FORBIDDEN_");
        assert.equal(continued.visibleTurnItems.at(-1)?.item.type, "user_message");
        assert.equal(continued.messages.at(-1)?.id, "exact-followup");
        // An ordinary run fork of the snapshot keeps its prefix in inherited paging,
        // and an exact fork can select that inherited runless user message again.
        const completed = { ...continued.runs[0]!, status: "completed" as const, completedAt: now };
        yield* eventSink.write({
          events: [
            {
              type: "run.updated",
              id: EventId.make("exact-finish"),
              threadId: targetThreadId,
              runId: completed.id,
              occurredAt: now,
              payload: completed,
            },
          ],
        });
        const nestedThreadId = ThreadId.make("exact-nested-native-fork");
        yield* orchestrator.dispatch({
          type: "thread.fork",
          commandId: CommandId.make("exact-nested-native"),
          sourceThreadId: targetThreadId,
          targetThreadId: nestedThreadId,
          sourcePoint: { type: "run", runId: completed.id },
          createdBy: "user",
          creationSource: "web",
        });
        const nested = yield* store.getThreadProjection(nestedThreadId);
        assert.isUndefined(nested.thread.viewcodeMessageFork);
        assert.include(JSON.stringify(nested.visibleTurnItems), "SELECTED_USER");
        assert.notInclude(JSON.stringify(nested.visibleTurnItems), "FORBIDDEN_");
        const nestedShell = yield* store.getThreadShell(nestedThreadId);
        assert.equal(nestedShell?.visibleItemCount, nested.visibleTurnItems.length);
        const nestedPage = yield* store.getThreadSnapshotWindow(nestedThreadId, { rowLimit: 150 });
        assert.include(JSON.stringify(nestedPage.projection.visibleTurnItems), "SELECTED_USER");
        assert.notInclude(JSON.stringify(nestedPage), "FORBIDDEN_");
        const exactAgainThreadId = ThreadId.make("exact-again");
        yield* orchestrator.dispatch({
          type: "thread.fork",
          commandId: CommandId.make("exact-again-create"),
          sourceThreadId: nestedThreadId,
          targetThreadId: exactAgainThreadId,
          sourcePoint: { type: "latest_stable" },
          sourceMessageId: MessageId.make(`fork:${targetThreadId}:selected-user`),
          createdBy: "user",
          creationSource: "web",
        });
        const exactAgain = yield* store.getThreadProjection(exactAgainThreadId);
        assert.lengthOf(exactAgain.messages, 121);
        assert.notInclude(JSON.stringify(exactAgain), "exact-followup");
        assert.notInclude(JSON.stringify(exactAgain), "FORBIDDEN_");
      }).pipe(Effect.provide(testCase.layer));
    }),
);

// A source with one finished turn, a goal, debug mode, a chosen title and two image messages.
const groupedLayer = ProviderReplayHarness.layerWithRegistry(
  { name: "viewcode-fork-lifecycle" },
  ProviderAdapterRegistry.layerFromAdapters([
    {
      instanceId: forkCases[0]!.instanceId,
      driver: forkCases[0]!.driver,
      getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
      planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
      openSession: () => Effect.die("Execution is paused after dispatch"),
    },
  ]),
  { runEffectWorker: false, threadGroupsEnabled: true },
);
const seedFinishedSource = Effect.fn("seedFinishedSource")(function* (prefix: string) {
  const { driver, instanceId, modelSelection } = forkCases[0]!;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const eventSink = yield* EventSink.EventSinkV2;
  const now = yield* DateTime.now;
  const sourceThreadId = ThreadId.make(`${prefix}-source`);
  const runId = RunId.make(`${prefix}-run`);
  const providerThreadId = ProviderThreadId.make(`${prefix}-native`);
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make(`${prefix}-create`),
    threadId: sourceThreadId,
    projectId: ProjectId.make(`${prefix}-project`),
    title: "Source",
    modelSelection,
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    createdBy: "user",
    creationSource: "web",
  });
  const sourceThread = (yield* orchestrator.getThreadProjection(sourceThreadId)).thread;
  const image = (id: string) => ({
    type: "image" as const,
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 1,
  });
  const userMessages = [
    { id: MessageId.make(`${prefix}-first`), attachments: [image(`${prefix}-shared`)] },
    { id: MessageId.make(`${prefix}-later`), attachments: [image(`${prefix}-source-only`)] },
  ];
  yield* eventSink.write({
    events: [
      {
        type: "thread.created",
        id: EventId.make(`${prefix}-settings`),
        threadId: sourceThreadId,
        occurredAt: now,
        payload: {
          ...sourceThread,
          titleRenamed: true,
          debugMode: true,
          viewcodeGoal: {
            objective: "Ship the release",
            pausedAt: null,
            updatedAt: DateTime.formatIso(now),
          },
        },
      },
      {
        type: "provider-thread.updated",
        id: EventId.make(`${prefix}-provider`),
        threadId: sourceThreadId,
        occurredAt: now,
        payload: {
          id: providerThreadId,
          driver,
          providerInstanceId: instanceId,
          providerSessionId: null,
          appThreadId: sourceThreadId,
          ownerNodeId: null,
          nativeThreadRef: { driver, nativeId: `${prefix}-strong`, strength: "strong" },
          nativeConversationHeadRef: null,
          status: "not_loaded",
          firstRunOrdinal: 1,
          lastRunOrdinal: 1,
          handoffIds: [],
          forkedFrom: null,
          createdAt: now,
          updatedAt: now,
        },
      },
      {
        type: "run.created",
        id: EventId.make(`${prefix}-run-created`),
        threadId: sourceThreadId,
        runId,
        occurredAt: now,
        payload: {
          id: runId,
          threadId: sourceThreadId,
          ordinal: 1,
          providerInstanceId: instanceId,
          modelSelection,
          providerThreadId,
          userMessageId: userMessages[0]!.id,
          rootNodeId: null,
          activeAttemptId: null,
          status: "completed",
          queuePosition: null,
          requestedAt: now,
          startedAt: now,
          completedAt: now,
          checkpointId: null,
          contextHandoffId: null,
        },
      },
      ...userMessages.flatMap((message, index) => [
        {
          type: "message.updated" as const,
          id: EventId.make(`${message.id}:message`),
          threadId: sourceThreadId,
          occurredAt: now,
          payload: {
            id: message.id,
            threadId: sourceThreadId,
            runId,
            nodeId: null,
            createdBy: "user" as const,
            creationSource: "web" as const,
            role: "user" as const,
            text: `question ${index}`,
            attachments: message.attachments,
            streaming: false,
            createdAt: now,
            updatedAt: now,
          },
        },
        {
          type: "turn-item.updated" as const,
          id: EventId.make(`${message.id}:item`),
          threadId: sourceThreadId,
          occurredAt: now,
          payload: {
            id: TurnItemId.make(`${message.id}:item`),
            threadId: sourceThreadId,
            runId,
            nodeId: null,
            providerThreadId,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: index + 1,
            status: "completed" as const,
            title: null,
            startedAt: now,
            completedAt: now,
            updatedAt: now,
            type: "user_message" as const,
            messageId: message.id,
            createdBy: "user" as const,
            creationSource: "web" as const,
            inputIntent: "turn_start" as const,
            text: `question ${index}`,
            attachments: message.attachments,
          },
        },
      ]),
    ],
  });
  const firstMessageId = userMessages[0]!.id;
  return { orchestrator, sourceThreadId, runId, firstMessageId, modelSelection };
});

it.effect("a message fork and its source keep the files the other still shows", () =>
  Effect.gen(function* () {
    const { orchestrator, sourceThreadId, firstMessageId, modelSelection } =
      yield* seedFinishedSource("shared-files");
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const forks = [ThreadId.make("shared-files-fork-1"), ThreadId.make("shared-files-fork-2")];
    for (const targetThreadId of forks) {
      yield* orchestrator.dispatch({
        type: "thread.fork",
        commandId: CommandId.make(`${targetThreadId}:create`),
        sourceThreadId,
        targetThreadId,
        sourcePoint: { type: "latest_stable" },
        sourceMessageId: firstMessageId,
        createdBy: "user",
        creationSource: "web",
      });
    }
    const fork = (yield* orchestrator.getThreadProjection(forks[0]!)).thread;
    // Clients read the fork's origin from this field; run forks use `forkedFrom`.
    assert.deepInclude(fork.viewcodeMessageFork, {
      sourceThreadId,
      messageId: firstMessageId,
    });
    // The fork is named like a run fork and titled by its own first message.
    assert.equal(fork.title, "Source fork");
    assert.isFalse(fork.titleRenamed);
    yield* orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make("shared-files-fork-question"),
      threadId: forks[0]!,
      messageId: MessageId.make("shared-files-fork-question"),
      text: "Try another approach",
      titleSeed: "Try another approach",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      modelSelection,
      createdBy: "user",
      creationSource: "web",
    });
    const titled = (yield* orchestrator.getThreadProjection(forks[0]!)).thread;
    assert.equal(titled.title, "Try another approach");
    assert.isNotNull(titled.titleRegeneration);

    const deletable = (threadId: ThreadId) => projections.getThreadAttachmentIds(threadId);
    assert.deepEqual(yield* deletable(forks[0]!), []);
    assert.deepEqual(yield* deletable(sourceThreadId), ["shared-files-source-only"]);
    yield* orchestrator.dispatch({
      type: "thread.delete",
      commandId: CommandId.make("shared-files-delete-fork"),
      threadId: forks[0]!,
    });
    // The second fork still shows the image, so deleting the source must keep it.
    assert.deepEqual(yield* deletable(sourceThreadId), ["shared-files-source-only"]);
    yield* orchestrator.dispatch({
      type: "thread.delete",
      commandId: CommandId.make("shared-files-delete-source"),
      threadId: sourceThreadId,
    });
    // Nothing else shows it now, so the last thread's deletion removes the file.
    assert.deepEqual(yield* deletable(forks[1]!), ["shared-files-shared"]);
  }).pipe(Effect.provide(groupedLayer)),
);

it.effect("a side chat takes no goal or group, ends with its parent and forks as a chat", () =>
  Effect.gen(function* () {
    const { orchestrator, sourceThreadId, runId, firstMessageId } =
      yield* seedFinishedSource("side");
    const sideChatId = ThreadId.make("side-chat");
    yield* orchestrator.dispatch({
      type: "thread.fork",
      kind: "sidechat",
      commandId: CommandId.make("side-chat:create"),
      sourceThreadId,
      targetThreadId: sideChatId,
      sourcePoint: { type: "run", runId },
      createdBy: "user",
      creationSource: "web",
    });
    const sideChat = (yield* orchestrator.getThreadProjection(sideChatId)).thread;
    assert.equal(sideChat.kind, "sidechat");
    assert.isNotNull(sideChat.forkedFrom);
    assert.isNull(sideChat.viewcodeGoal);
    assert.isFalse(sideChat.debugMode);
    assert.isUndefined(sideChat.group);
    assert.isUndefined((yield* orchestrator.getThreadProjection(sourceThreadId)).thread.group);

    const forkOfSideChatId = ThreadId.make("side-chat-fork");
    yield* orchestrator.dispatch({
      type: "thread.fork",
      commandId: CommandId.make("side-chat-fork:create"),
      sourceThreadId: sideChatId,
      targetThreadId: forkOfSideChatId,
      sourcePoint: { type: "latest_stable" },
      sourceMessageId: firstMessageId,
      createdBy: "user",
      creationSource: "web",
    });
    const forkOfSideChat = (yield* orchestrator.getThreadProjection(forkOfSideChatId)).thread;
    assert.notEqual(forkOfSideChat.kind, "sidechat");
    assert.isUndefined(forkOfSideChat.lineage.sideChat);

    yield* orchestrator.dispatch({
      type: "thread.archive",
      commandId: CommandId.make("side-chat:archive-parent"),
      threadId: sourceThreadId,
    });
    assert.isNotNull((yield* orchestrator.getThreadProjection(sideChatId)).thread.archivedAt);
    yield* orchestrator.dispatch({
      type: "thread.delete",
      commandId: CommandId.make("side-chat:delete-parent"),
      threadId: sourceThreadId,
    });
    assert.isNotNull((yield* orchestrator.getThreadProjection(sideChatId)).thread.deletedAt);
    assert.isNull((yield* orchestrator.getThreadProjection(forkOfSideChatId)).thread.deletedAt);
  }).pipe(Effect.provide(groupedLayer)),
);
