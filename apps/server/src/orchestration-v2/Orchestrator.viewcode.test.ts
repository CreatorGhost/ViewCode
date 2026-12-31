// ViewCode guards for dispatch rules the fork adds to the orchestrator.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  ProjectId,
  ProviderSessionId,
  ProviderThreadId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderSessionManager from "./ProviderSessionManager.ts";
import { BACKGROUND_WORK_REFUSALS } from "./UserFacingErrors.ts";

const instanceId = ProviderInstanceId.make("codex");
const otherInstanceId = ProviderInstanceId.make("codex-other");
const driver = ProviderDriverKind.make("codex");
const modelSelection = { instanceId, model: "gpt-5.1-codex" };
// A session that still runs a dev server the agent started.
const busyAdapter = {
  instanceId,
  driver,
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: ({ providerSessionId, runtimePolicy }) =>
    Effect.map(
      DateTime.now,
      (now) =>
        ({
          instanceId,
          driver,
          providerSessionId,
          providerSession: {
            id: providerSessionId,
            driver,
            providerInstanceId: instanceId,
            status: "ready",
            cwd: runtimePolicy.cwd,
            model: modelSelection.model,
            capabilities: CodexProviderCapabilities,
            createdAt: now,
            updatedAt: now,
            lastError: null,
          },
          events: Stream.never,
          hasPendingBackgroundWorkForThread: () => Effect.succeed(true),
        }) as unknown as ProviderAdapter.ProviderAdapterSessionRuntime,
    ),
} as ProviderAdapter.ProviderAdapter["Service"];
const layerDatabase = SqlitePersistence.layerMemory;
const layerTest = Layer.mergeAll(
  layerDatabase,
  ProjectionStore.layer.pipe(Layer.provide(NodeCrypto.layerDigest), Layer.provide(layerDatabase)),
  EffectOutbox.layer.pipe(Layer.provide(layerDatabase)),
  ProviderReplayHarness.layerWithRegistry(
    { name: "viewcode-orchestrator" },
    ProviderAdapterRegistry.layerFromAdapters([
      busyAdapter,
      { ...busyAdapter, instanceId: otherInstanceId },
    ]),
    { databaseLayer: layerDatabase, runEffectWorker: false },
  ),
);

it.effect("an account switch nobody asked for leaves a session with background work running", () =>
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const providerSessions = yield* ProviderSessionManager.ProviderSessionManagerV2;
    const outbox = yield* EffectOutbox.EffectOutboxV2;
    const threadId = ThreadId.make("thread:busy-switch");
    const sessionId = ProviderSessionId.make("session:busy-switch");
    const providerThreadId = ProviderThreadId.make("provider-thread:busy-switch");
    const now = yield* DateTime.now;
    yield* orchestrator.dispatch({
      type: "thread.create",
      commandId: CommandId.make("create-busy-switch"),
      threadId,
      projectId: ProjectId.make("project:busy-switch"),
      title: "Busy switch",
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      createdBy: "user",
      creationSource: "web",
    });
    const session = yield* providerSessions.open({
      threadId,
      providerSessionId: sessionId,
      modelSelection,
      runtimePolicy: {
        cwd: process.cwd(),
        runtimeMode: "full-access",
        interactionMode: "default",
      },
    });
    yield* projections.apply({
      id: EventId.make("busy-switch:session"),
      type: "provider-session.attached",
      threadId,
      occurredAt: now,
      payload: session.providerSession,
    });
    yield* projections.apply({
      id: EventId.make("busy-switch:provider-thread"),
      type: "provider-thread.updated",
      threadId,
      occurredAt: now,
      payload: {
        id: providerThreadId,
        driver,
        providerInstanceId: instanceId,
        providerSessionId: sessionId,
        appThreadId: threadId,
        ownerNodeId: null,
        nativeThreadRef: { driver, nativeId: "native:busy-switch", strength: "strong" },
        nativeConversationHeadRef: null,
        status: "idle",
        firstRunOrdinal: 1,
        lastRunOrdinal: 1,
        handoffIds: [],
        forkedFrom: null,
        createdAt: now,
        updatedAt: now,
      },
    });
    const target = { instanceId: otherInstanceId, model: modelSelection.model };
    const automatic = CommandId.make("server:account-switch:busy");
    const refused = yield* orchestrator
      .dispatch({
        type: "thread.model-selection.set",
        commandId: automatic,
        threadId,
        modelSelection: target,
        keepBackgroundWork: true,
      })
      .pipe(Effect.flip);
    assert.equal(String(refused.cause), BACKGROUND_WORK_REFUSALS.sessionChange);
    assert.deepEqual((yield* projections.getThread(threadId)).modelSelection, modelSelection);
    assert.deepEqual(yield* outbox.listByCommandId(automatic), []);

    // The user's own change still restarts the session instead of refusing.
    yield* orchestrator.dispatch({
      type: "thread.model-selection.set",
      commandId: CommandId.make("user-switch-busy"),
      threadId,
      modelSelection: target,
    });
    assert.deepEqual((yield* projections.getThread(threadId)).modelSelection, target);
  }).pipe(Effect.provide(layerTest)),
);
