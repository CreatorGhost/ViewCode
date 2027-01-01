import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import { viewCodeSettingsToMove } from "../peer/handoff/ThreadHandoff.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ThreadImportService from "./ThreadImportService.ts";

// ViewCode guard: moving a chat to another computer dropped its goal and debug mode. The move
// sent neither and the import never set them.

const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const adapter: ProviderAdapter.ProviderAdapter["Service"] = {
  instanceId: modelSelection.instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
  openSession: () => Effect.die("The effect worker does not run in this test"),
};
const runtime = ProviderReplayHarness.layerWithRegistry(
  { name: "thread-import-viewcode" },
  ProviderAdapterRegistry.layerFromAdapters([adapter]),
  {
    databaseLayer: SqlitePersistence.layerMemory,
    runEffectWorker: false,
    settings: {
      providerInstances: { [modelSelection.instanceId]: { driver: adapter.driver, enabled: true } },
    },
  },
);
const layer = Layer.mergeAll(
  runtime,
  ThreadImportService.layer.pipe(Layer.provide(Layer.mergeAll(runtime, NodeCrypto.layer))),
);

it.effect("a moved thread keeps its goal and debug mode", () =>
  Effect.gen(function* () {
    const goal = {
      objective: "Ship the login fix",
      pausedAt: null,
      updatedAt: "2026-10-06T10:00:00.000Z",
    };
    const sent = viewCodeSettingsToMove({ viewcodeGoal: goal, debugMode: true });
    assert.deepEqual(sent, { viewcodeGoal: goal, debugMode: true });
    // A thread with neither sends no new argument, so an older destination is not asked twice.
    assert.deepEqual(viewCodeSettingsToMove({ viewcodeGoal: null, debugMode: false }), {});

    const imports = yield* ThreadImportService.ThreadImportService;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const { threadId } = yield* imports.importThread({
      ...sent,
      source: {
        environmentId: EnvironmentId.make("environment:laptop"),
        threadId: ThreadId.make("thread:on-the-laptop"),
        handoffId: "handoff-goal",
      },
      projectId: ProjectId.make("project:box"),
      title: "Login fix",
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      linkOrigin: undefined,
      messages: [],
    });
    const thread = yield* projections.getThread(threadId);
    assert.deepEqual(thread.viewcodeGoal, goal);
    assert.isTrue(thread.debugMode);
  }).pipe(Effect.provide(layer)),
);
