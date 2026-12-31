import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { AuthOrchestrationReadScope, AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import {
  CommandId,
  EventId,
  MessageId,
  NodeId,
  ProjectId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2Command,
  type OrchestrationV2RunStatus,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { WsRpcGroup } from "@t3tools/contracts/rpc";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Option from "effect/Option";
import * as RpcTest from "effect/rpc/RpcTest";
import * as RpcAuthorization from "../auth/RpcAuthorization.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as EventSink from "./EventSink.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { withCreationProvenance } from "./ThreadManagementService.ts";

const instanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId, model: "gpt-5.1-codex" };
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider needed for command validation"),
} as ProviderAdapter.ProviderAdapter["Service"];
const database = SqlitePersistence.layerMemory;
const layerTest = Layer.mergeAll(
  database,
  ProjectionStore.layer.pipe(Layer.provide(database), Layer.provide(NodeCrypto.layerDigest)),
  ProviderReplayHarness.layerWithRegistry(
    { name: "viewcode-user-delegation" },
    ProviderAdapterRegistry.layerFromAdapters([adapter]),
    { databaseLayer: database, runEffectWorker: false },
  ),
);

const seed = Effect.fn("test.manualDelegation.seed")(function* (
  status: OrchestrationV2RunStatus = "completed",
) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const sink = yield* EventSink.EventSinkV2;
  const parentThreadId = ThreadId.make("thread:manual-parent");
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create-parent"),
    threadId: parentThreadId,
    projectId: ProjectId.make("project:manual"),
    title: "Parent",
    modelSelection,
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: "vc/parent",
    worktreePath: "/parent-checkout",
    createdBy: "user",
    creationSource: "web",
  });
  yield* orchestrator.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make("start-parent"),
    threadId: parentThreadId,
    messageId: MessageId.make("message:parent"),
    text: "Original work",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "user",
    creationSource: "web",
  });
  const parent = yield* projections.getThreadProjection(parentThreadId);
  const run = parent.runs[0]!;
  const node = parent.nodes.find((entry) => entry.id === run.rootNodeId)!;
  const now = yield* DateTime.now;
  yield* sink.write({
    events: [
      {
        id: EventId.make("finish-parent-run"),
        type: "run.updated",
        threadId: parentThreadId,
        runId: run.id,
        occurredAt: now,
        payload: { ...run, status, completedAt: now },
      },
      {
        id: EventId.make("finish-parent-node"),
        type: "node.updated",
        threadId: parentThreadId,
        runId: run.id,
        nodeId: node.id,
        occurredAt: now,
        payload: { ...node, status: "completed", completedAt: now },
      },
    ],
  });
  const command: Extract<OrchestrationV2Command, { type: "delegated_task.request" }> = {
    type: "delegated_task.request",
    viewcodeUserRequested: true,
    commandId: CommandId.make("manual-child"),
    parentThreadId,
    parentRunId: run.id,
    parentNodeId: node.id,
    task: "Inspect the code",
    title: "Inspector",
    modelSelection,
    runtimeMode: "full-access",
    interactionMode: "default",
    workspaceStrategy: { type: "worktree", baseRef: "vc/parent", startFromOrigin: false },
    completionWake: "settled_only",
    createdBy: "user",
    creationSource: "web",
  };
  return { orchestrator, projections, sink, command, parent, run, node };
});

it.effect(
  "creates a native delegated child from a completed parent in its own pending worktree",
  () =>
    Effect.gen(function* () {
      const { orchestrator, projections, command, parent } = yield* seed();
      yield* orchestrator.dispatch(command);
      const after = yield* projections.getThreadProjection(parent.thread.id);
      assert.equal(after.runs[0]!.status, "completed");
      assert.lengthOf(after.subagents, 1);
      const task = after.subagents[0]!;
      const child = yield* projections.getThreadProjection(task.childThreadId!);
      assert.equal(task.origin, "app_owned");
      assert.equal(task.createdBy, "user");
      assert.equal(child.thread.lineage.parentThreadId, parent.thread.id);
      assert.isNull(child.thread.worktreePath);
      assert.equal(child.runs[0]!.status, "preparing");
      assert.deepEqual(child.runs[0]!.workspacePreparation, command.workspaceStrategy);
      assert.equal(child.messages[0]!.text, command.task);
    }).pipe(Effect.provide(layerTest)),
);

it.effect.each([
  "agent",
  "mcp-spoof",
  "no-marker",
  "shared-workspace",
  "wrong-root",
  "missing-node",
] as const)("rejects unsafe completed-parent manual delegation: %s", (variant) =>
  Effect.gen(function* () {
    const { orchestrator, projections, command, sink, node, parent } = yield* seed();
    let attempt = command;
    if (variant === "agent") attempt = { ...command, createdBy: "agent" };
    if (variant === "mcp-spoof")
      attempt = withCreationProvenance(command, {
        createdBy: "agent",
        creationSource: "mcp",
      }) as typeof command;
    if (variant === "no-marker") attempt = { ...command, viewcodeUserRequested: false };
    if (variant === "shared-workspace")
      attempt = { ...command, workspaceStrategy: { type: "root" } };
    if (variant === "missing-node")
      attempt = { ...command, parentNodeId: NodeId.make("not-a-real-node") };
    if (variant === "wrong-root") {
      const other = { ...node, id: NodeId.make("real-sibling-not-root"), parentNodeId: node.id };
      yield* sink.write({
        events: [
          {
            id: EventId.make("sibling-node"),
            type: "node.updated",
            threadId: parent.thread.id,
            runId: command.parentRunId,
            nodeId: other.id,
            occurredAt: yield* DateTime.now,
            payload: other,
          },
        ],
      });
      attempt = { ...command, parentNodeId: other.id };
    }
    const result = yield* Effect.exit(orchestrator.dispatch(attempt));
    assert.equal(result._tag, "Failure");
    assert.lengthOf((yield* projections.getThreadProjection(parent.thread.id)).subagents, 0);
  }).pipe(Effect.provide(layerTest)),
);

it.effect("does not treat failed runs as completed parents", () =>
  Effect.gen(function* () {
    const { orchestrator, command } = yield* seed("failed");
    assert.equal((yield* Effect.exit(orchestrator.dispatch(command)))._tag, "Failure");
  }).pipe(Effect.provide(layerTest)),
);

it.effect("rejects manual children after their parent thread is archived", () =>
  Effect.gen(function* () {
    const { orchestrator, command } = yield* seed();
    yield* orchestrator.dispatch({
      type: "thread.archive",
      commandId: CommandId.make("archive-parent"),
      threadId: command.parentThreadId,
    });
    assert.equal((yield* Effect.exit(orchestrator.dispatch(command)))._tag, "Failure");
  }).pipe(Effect.provide(layerTest)),
);

it.effect("the user-requested marker cannot bypass authenticated operate permission", () =>
  Effect.gen(function* () {
    const method = ORCHESTRATION_V2_WS_METHODS.dispatchCommand;
    const group = WsRpcGroup.omit(
      ...[...WsRpcGroup.requests.keys()].filter(
        (tag): tag is Exclude<keyof typeof RpcAuthorization.RPC_REQUIRED_SCOPES, typeof method> =>
          tag !== method,
      ),
    );
    let handled = false;
    const client = yield* RpcTest.makeClient(group).pipe(
      Effect.provide(
        Layer.mergeAll(
          group.toLayerHandler(method, () =>
            Effect.sync(() => {
              handled = true;
              return { sequence: 1 };
            }),
          ),
          RpcAuthorization.layer([AuthOrchestrationReadScope]),
        ),
      ),
    );
    const error = yield* client[method]({
      type: "delegated_task.request",
      viewcodeUserRequested: true,
      commandId: CommandId.make("manual-readonly"),
      parentThreadId: ThreadId.make("parent"),
      parentRunId: RunId.make("run"),
      parentNodeId: NodeId.make("root"),
      task: "Inspect",
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      workspaceStrategy: { type: "worktree", baseRef: "HEAD" },
      createdBy: "user",
      creationSource: "web",
    }).pipe(Effect.flip);
    assert.propertyVal(error, "requiredPermission", AuthOrchestrationOperateScope);
    assert.isFalse(handled);
  }).pipe(Effect.scoped),
);

it.effect(
  "reports a manual child's terminal result back through the native continuation worker after its parent completed",
  () =>
    Effect.gen(function* () {
      const { orchestrator, projections, sink, command, parent } = yield* seed();
      yield* orchestrator.dispatch(command);
      const task = (yield* projections.getThreadProjection(parent.thread.id)).subagents[0]!;
      const child = yield* projections.getThreadProjection(task.childThreadId!);
      const childRun = child.runs[0]!;
      const afterSequence = yield* sink.latestSequence();
      const now = yield* DateTime.now;
      yield* sink.write({
        events: [
          {
            id: EventId.make("manual-child-result"),
            type: "message.updated",
            threadId: child.thread.id,
            runId: childRun.id,
            occurredAt: now,
            payload: {
              id: MessageId.make("manual-child-result"),
              threadId: child.thread.id,
              runId: childRun.id,
              nodeId: childRun.rootNodeId,
              role: "assistant",
              text: "MANUAL_CHILD_REPORT",
              attachments: [],
              streaming: false,
              createdBy: "agent",
              creationSource: "provider",
              createdAt: now,
              updatedAt: now,
            },
          },
          {
            id: EventId.make("manual-child-completed"),
            type: "run.updated",
            threadId: child.thread.id,
            runId: childRun.id,
            occurredAt: now,
            payload: { ...childRun, status: "completed", startedAt: now, completedAt: now },
          },
        ],
      });
      yield* orchestrator.recoverDelegatedTask(child.thread.id, { sourceRunId: childRun.id });
      const wake = yield* sink.stream({ afterSequence, eventType: "message.updated" }).pipe(
        Stream.filter(
          (stored) =>
            stored.event.type === "message.updated" &&
            stored.event.threadId === parent.thread.id &&
            stored.event.payload.delegatedCompletion?.parentRunId === command.parentRunId,
        ),
        Stream.runHead,
        Effect.timeout("3 seconds"),
      );
      assert.isTrue(Option.isSome(wake));
      const after = yield* projections.getThreadProjection(parent.thread.id);
      const completedTask = after.subagents.find((entry) => entry.id === task.id)!;
      assert.equal(completedTask.status, "completed");
      assert.include(completedTask.result!, "MANUAL_CHILD_REPORT");
      assert.equal(after.runs.find((run) => run.id === command.parentRunId)!.status, "completed");
      const report = after.messages.find(
        (message) => message.delegatedCompletion?.parentRunId === command.parentRunId,
      )!;
      assert.equal(report.createdBy, "agent");
      assert.equal(report.creationSource, "server");
      assert.include(report.delegatedCompletion!.taskIds, task.id);
      assert.isNotNull(report.runId);
      assert.notEqual(report.runId, command.parentRunId);
      assert.isDefined(after.runs.find((run) => run.id === report.runId));
    }).pipe(Effect.provide(layerTest)),
);

it.effect.each(["stopped", "disposed"] as const)(
  "rejects a new manual child on a %s reporting cohort without reopening it",
  (disposition) =>
    Effect.gen(function* () {
      const { orchestrator, projections, sink, command, run, parent } = yield* seed();
      const now = yield* DateTime.now;
      yield* sink.write({
        events: [
          {
            id: EventId.make(`manual-closed-${disposition}`),
            type: "run.updated",
            threadId: parent.thread.id,
            runId: run.id,
            occurredAt: now,
            payload: {
              ...run,
              status: "completed",
              completedAt: now,
              delegatedCompletion: { disposition, nextGeneration: 3, delivery: null },
            },
          },
        ],
      });
      const error = yield* orchestrator.dispatch(command).pipe(Effect.flip);
      assert.equal(error._tag, "OrchestratorDispatchError");
      assert.include(String(error.cause), "Send another message");
      const after = yield* projections.getThreadProjection(parent.thread.id);
      assert.lengthOf(after.subagents, 0);
      assert.equal(after.runs[0]!.delegatedCompletion!.disposition, disposition);
      assert.equal(after.runs[0]!.delegatedCompletion!.nextGeneration, 3);
    }).pipe(Effect.provide(layerTest)),
);
