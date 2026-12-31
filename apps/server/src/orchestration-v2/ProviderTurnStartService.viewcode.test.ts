import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, vi } from "vite-plus/test";
import { it as effectIt } from "@effect/vitest";
import {
  CheckpointScopeId,
  ContextHandoffId,
  ContextTransferId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderSessionId,
  ProviderThreadId,
  RunAttemptId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ContextHandoff,
  OrchestrationV2DomainEvent,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as DelegateLaunches from "./DelegateLaunches.ts";
import * as GitWorkflow from "../git/GitWorkflowService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderAuthService from "../provider/ProviderAuthService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ContextHandoffService from "./ContextHandoffService.ts";
import * as EventSink from "./EventSink.ts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProjectStore from "./ProjectStore.ts";
import * as BackgroundCompactionService from "./BackgroundCompactionService.ts";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as ProviderSessionManager from "./ProviderSessionManager.ts";
import * as ProviderTurnStart from "./ProviderTurnStartService.ts";
import * as RunExecutionService from "./RunExecutionService.ts";
import * as RuntimePolicy from "./RuntimePolicy.ts";
import * as ProjectSetupScriptRunner from "../project/ProjectSetupScriptRunner.ts";
import { layerNoTaskFolders } from "../../testkit/ProviderTurnStartFixtures.ts";
import { ThreadWorktreeRestore } from "../workspace/restoreMissingWorktree.ts";
import * as TurnItemPositionStore from "./TurnItemPositionStore.ts";

const now = DateTime.makeUnsafe("2026-11-07T12:00:00Z");
const driver = ProviderDriverKind.make("codex");
const instanceId = ProviderInstanceId.make("codex-personal");
const threadId = ThreadId.make("thread-fork-target");
const sourceThreadId = ThreadId.make("thread-fork-source");
const sourceRunId = RunId.make("run-fork-source");
const runId = RunId.make("run-fork-target");
const rootNodeId = NodeId.make("root-fork-target");
const attemptId = RunAttemptId.make("attempt-fork-target");
const providerThreadId = ProviderThreadId.make("provider-thread-fork-target");
const sourceProviderThreadId = ProviderThreadId.make("provider-thread-fork-source");
const providerSessionId = ProviderSessionId.make("provider-session-fork");
const transferId = ContextTransferId.make("transfer-fork");
const messageId = MessageId.make("message-fork-target");
const checkpointScopeId = CheckpointScopeId.make("scope-fork-target");

type Projection = OrchestrationV2ThreadProjection;

/** `customize` turns the fork scenario into another one; mocks it adds win over the defaults. */
function makeForkHarness(
  customize?: (base: { readonly projection: Projection; readonly session: object }) => {
    readonly projection: Projection;
    readonly session: object;
    readonly projectionStore?: object;
    readonly sessionManager?: object;
  },
) {
  const run: OrchestrationV2ThreadProjection["runs"][number] = {
    id: runId,
    threadId,
    ordinal: 1,
    providerInstanceId: instanceId,
    modelSelection: { instanceId, model: "gpt-5.4" },
    providerThreadId,
    userMessageId: messageId,
    rootNodeId,
    activeAttemptId: attemptId,
    status: "starting",
    requestedAt: now,
    startedAt: null,
    completedAt: null,
    checkpointId: null,
    contextHandoffId: null,
  };
  const providerThread: OrchestrationV2ThreadProjection["providerThreads"][number] = {
    id: providerThreadId,
    driver,
    providerInstanceId: instanceId,
    providerSessionId,
    appThreadId: threadId,
    ownerNodeId: null,
    nativeThreadRef: null,
    nativeConversationHeadRef: null,
    status: "not_loaded",
    firstRunOrdinal: 1,
    lastRunOrdinal: 1,
    handoffIds: [],
    forkedFrom: null,
    createdAt: now,
    updatedAt: now,
  };
  const sourceProviderThread = {
    ...providerThread,
    id: sourceProviderThreadId,
    appThreadId: sourceThreadId,
    nativeThreadRef: { driver, nativeId: "source-native-session", strength: "strong" as const },
  };
  // One projection serves both threads: the fork reads the source run and its
  // provider thread from it, and the target run from it.
  let projection: OrchestrationV2ThreadProjection = {
    thread: {
      id: threadId,
      activeProviderThreadId: providerThreadId,
      projectId: ProjectId.make("project-fork"),
      branch: null,
      worktreePath: null,
      lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    } as OrchestrationV2ThreadProjection["thread"],
    runs: [
      {
        ...run,
        id: sourceRunId,
        threadId: sourceThreadId,
        providerThreadId: sourceProviderThreadId,
        status: "completed",
      },
      run,
    ],
    attempts: [
      {
        id: attemptId,
        runId,
        rootNodeId,
        attemptOrdinal: 1,
        providerInstanceId: instanceId,
        providerThreadId,
        providerTurnId: null,
        reason: "initial",
        status: "pending",
        startedAt: null,
        completedAt: null,
      },
    ],
    nodes: [
      {
        id: rootNodeId,
        threadId,
        runId,
        parentNodeId: null,
        rootNodeId,
        kind: "root_turn",
        status: "pending",
        countsForRun: true,
        providerThreadId,
        providerTurnId: null,
        nativeItemRef: null,
        runtimeRequestId: null,
        checkpointScopeId,
        startedAt: null,
        completedAt: null,
      },
    ],
    providerThreads: [sourceProviderThread, providerThread],
    messages: [
      {
        id: messageId,
        threadId,
        runId,
        nodeId: rootNodeId,
        role: "user",
        text: "Write it all up in one file",
        attachments: [],
        streaming: false,
        createdBy: "user",
        creationSource: "web",
        createdAt: now,
        updatedAt: now,
      },
    ],
    checkpointScopes: [
      {
        id: checkpointScopeId,
        threadId,
        runId,
        nodeId: rootNodeId,
        parentScopeId: null,
        providerThreadId,
        kind: "root_run",
        ordinalWithinParent: 0,
        advancesAppRunCount: true,
        cwd: "/tmp/fork-target",
        createdAt: now,
      },
    ],
    providerSessions: [],
    providerTurns: [],
    contextHandoffs: [],
    contextTransfers: [
      {
        id: transferId,
        type: "fork",
        sourceThreadId,
        targetThreadId: threadId,
        sourcePoint: { threadId: sourceThreadId, runId: sourceRunId },
        basePoint: null,
        sourceProviderInstanceId: instanceId,
        targetProviderInstanceId: instanceId,
        targetRunId: runId,
        status: "pending",
        resolution: null,
        createdBy: "user",
        error: null,
        createdAt: now,
        updatedAt: now,
        consumedAt: null,
      },
    ],
    turnItems: [],
    visibleTurnItems: [],
    runtimeRequests: [],
    subagents: [],
    plans: [],
    checkpoints: [],
    updatedAt: now,
  };

  const events: Array<OrchestrationV2DomainEvent> = [];
  const forkThread = vi.fn(() =>
    Effect.fail(
      new ProviderAdapter.ProviderAdapterForkThreadError({
        driver,
        providerThreadId: sourceProviderThreadId,
        cause: "Session source-native-session not found in project directory",
      }),
    ),
  );
  const freshNativeThread = {
    ...providerThread,
    nativeThreadRef: { driver, nativeId: "fresh-native-session", strength: "strong" as const },
  };
  const ensureThread = vi.fn(() => Effect.succeed(freshNativeThread));
  const handoff = {
    id: ContextHandoffId.make("handoff-fork-fallback"),
    transferId,
    threadId,
    targetRunId: runId,
    fromProviderThreadIds: [sourceProviderThreadId],
    toProviderThreadId: providerThreadId,
    coveredRunOrdinals: { from: 1, to: 1 },
    strategy: "full_thread_summary",
    status: "ready",
    summaryMessageId: null,
    summaryText: "Earlier: the source conversation.",
    createdByProviderInstanceId: null,
    createdAt: now,
    updatedAt: now,
  } as OrchestrationV2ContextHandoff;
  const prepareProviderHandoff = vi.fn(() => Effect.succeed(handoff));
  const forkSession = {
    driver,
    providerSession: {
      id: providerSessionId,
      driver,
      providerInstanceId: instanceId,
      status: "ready",
      cwd: "/tmp/fork-target",
      model: null,
      capabilities: CodexProviderCapabilities,
      createdAt: now,
      updatedAt: now,
      lastError: null,
    },
    forkThread,
    ensureThread,
  };
  const custom = customize?.({ projection, session: forkSession });
  if (custom !== undefined) projection = custom.projection;
  const session = custom?.session ?? forkSession;
  const startRootRun = vi.fn(() => Effect.void);
  const writeIfRunCurrent = vi.fn(({ events: incoming }) =>
    Effect.sync(() => {
      for (const event of incoming) {
        events.push(event);
        projection = ProjectionStore.applyToProjection(projection, event);
      }
      return { committed: true, storedEvents: [] };
    }),
  );
  const write = vi.fn(({ events: incoming }) =>
    Effect.sync(() => {
      for (const event of incoming) {
        events.push(event);
        projection = ProjectionStore.applyToProjection(projection, event);
      }
      return { storedEvents: [] };
    }),
  );
  const withConversation = () => ({ ...projection, hasConversation: true, routableSubagents: [] });

  const layer = ProviderTurnStart.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(ProjectSetupScriptRunner.ProjectSetupScriptRunner)({
          runForThread: () => Effect.succeed({ status: "no-script" }),
        }),
        Layer.mock(ThreadWorktreeRestore)({
          markSetupPending: () => Effect.void,
          pendingSetup: () => Effect.undefined,
          setupDone: () => Effect.void,
          runSetupOnce: (_worktreePath, setup) => setup,
        }),
        Layer.mock(TurnItemPositionStore.TurnItemPositionStoreV2)({
          allocate: () => Effect.succeed(1),
        }),
        layerNoTaskFolders,
        Layer.mock(ContextHandoffService.ContextHandoffServiceV2)({ prepareProviderHandoff }),
        Layer.mock(EventSink.EventSinkV2)({ write, writeIfRunCurrent } as never),
        IdAllocator.layer,
        Path.layer,
        Layer.mock(ServerConfig.ServerConfig)({
          worktreesDir: "/tmp/fork-worktrees",
        } as ServerConfig.ServerConfig["Service"]),
        ServerSettings.layerTest(),
        FileSystem.layerNoop({ exists: () => Effect.succeed(true) }),
        Layer.mock(GitWorkflow.GitWorkflowService)({
          pruneWorktrees: () => Effect.void,
          createWorktree: () => Effect.succeed({} as never),
          repositoryRoot: () => Effect.succeed("/tmp/fork"),
        }),
        Layer.mock(ProjectService.ProjectService)({
          getById: () =>
            Effect.succeedSome({ workspaceRoot: "/tmp/fork", trackedFolders: [] } as never),
        }),
        Layer.mock(ProjectStore.ProjectStoreV2)({
          get: () =>
            Effect.succeedSome({ workspaceRoot: "/tmp/fork", trackedFolders: [] } as never),
        }),
        BackgroundCompactionService.layer,
        Layer.mock(ProjectionStore.ProjectionStoreV2)({
          getThreadRecords: () => Effect.succeed(projection),
          getTurnStartContext: () =>
            Effect.succeed({ ...withConversation(), omittedCompletedRuns: false }),
          getRuntimeRecoveryProjection: () => Effect.succeed(withConversation()),
          getTurnStartHistory: () => Effect.succeed([]),
          getInheritedBackgroundTurnItems: () => Effect.succeed([]),
          // The fork carries the source run it was cut from.
          getForkSourceRunIds: () => Effect.succeed([sourceRunId]),
          getBoundedHandoffItems: () => Effect.succeed([]),
          getRun: (_threadId, id) =>
            Effect.succeed(projection.runs.find((entry) => entry.id === id)),
          ...custom?.projectionStore,
        }),
        Layer.mock(ProviderSessionManager.ProviderSessionManagerV2)({
          open: () => Effect.succeed(session as never),
          holdForTurnStart: (_hold, effect) => effect,
          ...custom?.sessionManager,
        }),
        Layer.mock(ProviderAuthService.ProviderAuthService)({
          tryHandlePromptCommand: () => Effect.succeed(false),
        }),
        Layer.mock(RunExecutionService.RunExecutionServiceV2)({
          startRootRun,
          forkBaseline: () => Effect.succeed(Effect.void),
        }),
        Layer.mock(RuntimePolicy.RuntimePolicyV2)({
          resolve: () => Effect.succeed({ cwd: "/tmp/fork-target" } as never),
        }),
      ),
    ),
  );

  return {
    events,
    forkThread,
    ensureThread,
    prepareProviderHandoff,
    startRootRun,
    projection: () => projection,
    start: Effect.gen(function* () {
      yield* (yield* ProviderTurnStart.ProviderTurnStartServiceV2).start({ threadId, runId });
    }).pipe(
      Effect.provide(
        layer.pipe(
          Layer.provide(NodeCrypto.layerSecureRandom),
          Layer.provide(
            DelegateLaunches.layer.pipe(Layer.provide(ProviderInstanceRegistry.layerEmpty)),
          ),
        ),
      ),
    ),
  };
}

// ViewCode guard: a native fork that cannot work (a Claude transcript over
// 2 GiB) used to fail every turn of the fork. It must fall back to portable
// context from the source thread instead.
effectIt.effect("starts a fork from portable context when the native fork fails (ViewCode)", () =>
  Effect.gen(function* () {
    const harness = makeForkHarness();

    yield* harness.start;

    expect(harness.forkThread).toHaveBeenCalledOnce();
    expect(harness.ensureThread).toHaveBeenCalledWith(
      expect.objectContaining({
        existingProviderThread: expect.objectContaining({ nativeThreadRef: null }),
      }),
    );
    expect(harness.prepareProviderHandoff).toHaveBeenCalledWith(
      expect.objectContaining({
        transferId,
        fromProviderThreadIds: [sourceProviderThreadId],
        strategy: "full_thread_summary",
      }),
    );
    const transfer = harness.projection().contextTransfers.find((t) => t.id === transferId);
    expect(transfer?.status).toBe("resolved_portable");
    expect(transfer?.resolution).toEqual({
      strategy: "portable_context",
      contextHandoffId: "handoff-fork-fallback",
    });
    expect(harness.startRootRun).toHaveBeenCalledOnce();
  }),
);

// ViewCode guard: agy's stored session can be what lost its checkpoint, and then the restarted
// process fails every turn the same way. After two such failures in a row on one native session
// the next turn must open a new native session with the chat's history, not resume.
function makeAntigravityHarness(secondFailure: string) {
  const antigravity = ProviderDriverKind.make("antigravity");
  const nativeThreadRef = {
    driver: antigravity,
    nativeId: "stuck-session",
    strength: "strong" as const,
  };
  const resumeThread = vi.fn((input: { providerThread: object }) =>
    Effect.succeed(input.providerThread),
  );
  const ensureThread = vi.fn((input: { existingProviderThread: object }) =>
    Effect.succeed({
      ...input.existingProviderThread,
      nativeThreadRef: { ...nativeThreadRef, nativeId: "fresh-session" },
    }),
  );
  const failures: Record<string, string> = {
    "run-lost-1": "provider_session_lost",
    "run-lost-2": secondFailure,
  };
  const harness = makeForkHarness(({ projection, session }) => {
    const run = projection.runs.find((entry) => entry.id === runId)!;
    const attempt = projection.attempts[0]!;
    const failed = (ordinal: number) => ({
      run: {
        ...run,
        id: RunId.make(`run-lost-${ordinal}`),
        ordinal,
        status: "failed" as const,
        activeAttemptId: RunAttemptId.make(`attempt-lost-${ordinal}`),
      },
      attempt: {
        ...attempt,
        id: RunAttemptId.make(`attempt-lost-${ordinal}`),
        runId: RunId.make(`run-lost-${ordinal}`),
        nativeThreadId: nativeThreadRef.nativeId,
        status: "failed" as const,
      },
    });
    const earlier = [failed(1), failed(2)];
    return {
      projection: {
        ...projection,
        runs: [...earlier.map((entry) => entry.run), { ...run, ordinal: 3 }],
        attempts: [...earlier.map((entry) => entry.attempt), attempt],
        providerThreads: projection.providerThreads.map((thread) =>
          thread.id === providerThreadId
            ? { ...thread, driver: antigravity, nativeThreadRef, status: "active" as const }
            : thread,
        ),
        contextTransfers: [],
      },
      session: { ...session, driver: antigravity, resumeThread, ensureThread },
      projectionStore: {
        getNodeErrorItems: (_threadId: ThreadId, id: RunId) =>
          Effect.succeed([{ failure: { code: failures[id] ?? null, message: "failed" } }]),
        sumTurnStartHistory: () => Effect.succeed(0),
        getProviderSwitchHistory: () =>
          Effect.succeed([
            {
              id: "item-lost-1",
              type: "user_message",
              runId: "run-lost-1",
              messageId: "message-lost-1",
              text: "Carry on",
              attachments: [],
            },
          ]),
      },
      sessionManager: { forgetLoadedProviderThread: () => Effect.void },
    };
  });
  return { ...harness, resumeThread, ensureThread };
}

effectIt.effect(
  "opens a fresh Antigravity session after two lost-checkpoint failures in a row (ViewCode)",
  () =>
    Effect.gen(function* () {
      const harness = makeAntigravityHarness("provider_session_lost");

      yield* harness.start;

      expect(harness.resumeThread).not.toHaveBeenCalled();
      expect(harness.ensureThread).toHaveBeenCalledWith(
        expect.objectContaining({
          forceNewNativeThread: true,
          existingProviderThread: expect.objectContaining({ nativeThreadRef: null }),
        }),
      );
      expect(harness.prepareProviderHandoff).toHaveBeenCalledWith(
        expect.objectContaining({
          strategy: "full_thread_summary",
          fromProviderThreadIds: [providerThreadId],
          toProviderThreadId: providerThreadId,
          coveredRunOrdinals: { from: 1, to: 2 },
        }),
      );
      expect(harness.startRootRun).toHaveBeenCalledOnce();
    }),
);

effectIt.effect(
  "keeps resuming Antigravity when the last failure was another error (ViewCode)",
  () =>
    Effect.gen(function* () {
      const harness = makeAntigravityHarness("rate_limited");

      yield* harness.start;

      expect(harness.resumeThread).toHaveBeenCalledOnce();
      expect(harness.ensureThread).not.toHaveBeenCalled();
      expect(harness.startRootRun).toHaveBeenCalledOnce();
    }),
);
