import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  MessageId,
  NodeId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as EventSink from "./EventSink.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";

// ViewCode guard: archiving a lead takes its idle agents and restoring it brings them back.
// Archive cascaded to side chats only, so a lead archived alone left its agents as top-level
// chats. Side chats are covered by ThreadFork.viewcode.test.ts.

const driver = ProviderDriverKind.make("codex");
const instanceId = ProviderInstanceId.make(driver);
const modelSelection = { instanceId, model: "test-model" };
const adapter: ProviderAdapter.ProviderAdapter["Service"] = {
  instanceId,
  driver,
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
  openSession: () => Effect.die("Execution is paused after dispatch"),
};
const layer = ProviderReplayHarness.layerWithRegistry(
  { name: "viewcode-archive-agents" },
  ProviderAdapterRegistry.layerFromAdapters([adapter]),
  { runEffectWorker: false },
);

const lead = ThreadId.make("archive-lead");

const setup = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const eventSink = yield* EventSink.EventSinkV2;
  const create = Effect.fnUntraced(function* (threadId: ThreadId, parent: ThreadId | null) {
    yield* orchestrator.dispatch({
      type: "thread.create",
      commandId: CommandId.make(`${threadId}:create`),
      threadId,
      projectId: ProjectId.make("archive-project"),
      title: threadId,
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      createdBy: "user",
      creationSource: "web",
    });
    if (parent === null) return;
    const { thread } = yield* orchestrator.getThreadProjection(threadId);
    yield* eventSink.write({
      events: [
        {
          type: "thread.created",
          id: EventId.make(`${threadId}:as-agent`),
          threadId,
          occurredAt: yield* DateTime.now,
          payload: {
            ...thread,
            lineage: {
              ...thread.lineage,
              parentThreadId: parent,
              relationshipToParent: "subagent",
              rootThreadId: lead,
            },
          },
        },
      ],
    });
  });
  const change = (type: "thread.archive" | "thread.unarchive", threadId: ThreadId, n = 0) =>
    orchestrator.dispatch({
      type,
      commandId: CommandId.make(`${threadId}:${type}:${n}`),
      threadId,
    });
  const archived = (threadId: ThreadId) =>
    orchestrator
      .getThreadProjection(threadId)
      .pipe(Effect.map(({ thread }) => thread.archivedAt !== null));
  return { orchestrator, eventSink, create, change, archived };
});

it.effect("archives a lead with its idle agents and restores the ones archived with it", () =>
  Effect.gen(function* () {
    const { orchestrator, create, change, archived } = yield* setup;

    const idle = ThreadId.make("archive-agent-idle");
    const nested = ThreadId.make("archive-agent-nested");
    const working = ThreadId.make("archive-agent-working");
    const earlier = ThreadId.make("archive-agent-earlier");
    yield* create(lead, null);
    yield* create(idle, lead);
    yield* create(nested, idle);
    yield* create(working, lead);
    yield* create(earlier, lead);
    yield* orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make("archive-agent-working:message"),
      threadId: working,
      messageId: MessageId.make("archive-agent-working:message"),
      text: "Keep going",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      modelSelection,
      createdBy: "user",
      creationSource: "web",
    });
    // Archived by the user on its own, well before the lead.
    yield* change("thread.archive", earlier);
    yield* TestClock.adjust(Duration.minutes(10));

    yield* change("thread.archive", lead);
    assert.isTrue(yield* archived(idle));
    assert.isTrue(yield* archived(nested));
    // A working agent is never hidden.
    assert.isFalse(yield* archived(working));

    yield* change("thread.unarchive", lead);
    assert.isFalse(yield* archived(idle));
    assert.isFalse(yield* archived(nested));
    assert.isTrue(yield* archived(earlier));

    // An older client archives the tree agents first, then the lead: still one batch.
    yield* change("thread.archive", idle, 1);
    yield* TestClock.adjust(Duration.seconds(5));
    yield* change("thread.archive", lead, 1);
    yield* change("thread.unarchive", lead, 1);
    assert.isFalse(yield* archived(idle));
    assert.isTrue(yield* archived(earlier));
  }).pipe(Effect.provide(layer)),
);

// An agent skipped for its own running delegated task was not counted as kept, so the idle
// agents under it were archived and hidden while it stayed listed.
it.effect("keeps the agents under an agent that stays for its running delegated task", () =>
  Effect.gen(function* () {
    const { eventSink, create, change, archived } = yield* setup;
    const delegating = ThreadId.make("archive-agent-delegating");
    const under = ThreadId.make("archive-agent-under-delegating");
    const idle = ThreadId.make("archive-agent-idle");
    yield* create(lead, null);
    yield* create(delegating, lead);
    yield* create(under, delegating);
    yield* create(idle, lead);
    const now = yield* DateTime.now;
    yield* eventSink.write({
      events: [
        {
          type: "subagent.updated",
          id: EventId.make("archive-agent-delegating:task"),
          threadId: delegating,
          occurredAt: now,
          payload: {
            id: NodeId.make("archive-agent-delegating:task"),
            threadId: delegating,
            runId: null,
            parentNodeId: NodeId.make("archive-agent-delegating:node"),
            origin: "app_owned",
            createdBy: "agent",
            driver,
            providerInstanceId: instanceId,
            providerThreadId: null,
            childThreadId: ThreadId.make("archive-remote-task"),
            nativeTaskRef: null,
            prompt: "",
            title: null,
            model: null,
            status: "running",
            result: null,
            startedAt: now,
            completedAt: null,
            updatedAt: now,
          },
        },
      ],
    });

    yield* change("thread.archive", lead);
    assert.isTrue(yield* archived(lead));
    assert.isTrue(yield* archived(idle));
    assert.isFalse(yield* archived(delegating));
    assert.isFalse(yield* archived(under));
  }).pipe(Effect.provide(layer)),
);
