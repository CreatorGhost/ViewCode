import { describe, expect, it } from "vite-plus/test";
import {
  CheckpointId,
  CheckpointRef,
  CheckpointScopeId,
  EnvironmentId,
  EventId,
  MessageId,
  NodeId,
  PlanId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { v2Now, v2Projection, v2ThreadShell } from "./state/orchestrationV2TestFixtures.ts";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "./state/threadState.ts";
import { derivePendingRequests } from "./pendingRequests.ts";
import { viewCodeThread, viewCodeThreadShell } from "./viewcodeThread.ts";
import { createViewCodeThreadDetailAtoms } from "./viewcodeThreadAtoms.ts";

const runId = RunId.make("run:adapter");
const nodeId = NodeId.make("node:adapter");
const base = {
  threadId: v2Projection.thread.id,
  runId,
  nodeId,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 0,
  status: "completed",
  title: null,
  startedAt: v2Now,
  completedAt: v2Now,
  updatedAt: v2Now,
} as const;
const command: OrchestrationV2TurnItem = {
  ...base,
  id: TurnItemId.make("item:command"),
  type: "command_execution",
  input: "git status",
  output: "clean",
  exitCode: 0,
};
const plan: OrchestrationV2TurnItem = {
  ...base,
  id: TurnItemId.make("item:plan"),
  type: "proposed_plan",
  planId: PlanId.make("plan:adapter"),
  markdown: "Keep the original screens",
  streaming: false,
};
const approvalId = RuntimeRequestId.make("request:approval");
const questionId = RuntimeRequestId.make("request:question");
const approval: OrchestrationV2TurnItem = {
  ...base,
  status: "waiting",
  id: TurnItemId.make("item:approval"),
  type: "approval_request",
  requestId: approvalId,
  requestKind: "command",
  prompt: "Run the check?",
};
const question: OrchestrationV2TurnItem = {
  ...base,
  status: "waiting",
  id: TurnItemId.make("item:question"),
  type: "user_input_request",
  requestId: questionId,
  responseMode: "message",
  questions: [
    {
      id: "choice",
      header: "Choice",
      question: "Which one?",
      options: [{ label: "Keep", description: "Preserve it", value: "keep" }],
    },
  ],
};
const items = [command, plan, approval, question];
const projection: OrchestrationV2ThreadProjection = {
  ...v2Projection,
  messages: [
    {
      id: MessageId.make("message:adapter"),
      threadId: v2Projection.thread.id,
      runId,
      nodeId: null,
      role: "user",
      text: "Original request",
      attachments: [],
      streaming: false,
      createdAt: v2Now,
      updatedAt: v2Now,
      createdBy: "user",
      creationSource: "mobile",
    },
  ],
  turnItems: items,
  visibleTurnItems: items.map((item, position) => ({
    item,
    position,
    visibility: "local",
    sourceThreadId: item.threadId,
    sourceItemId: item.id,
  })),
  checkpoints: [
    {
      id: CheckpointId.make("checkpoint:adapter"),
      threadId: v2Projection.thread.id,
      scopeId: CheckpointScopeId.make("scope:adapter"),
      runId,
      nodeId,
      parentCheckpointId: null,
      ordinalWithinScope: 1,
      appRunOrdinal: 3,
      ref: CheckpointRef.make("refs/t3/checkpoint"),
      status: "ready",
      files: [{ path: "file.ts", kind: "modified", additions: 2, deletions: 1 }],
      capturedAt: v2Now,
    },
  ],
  runtimeRequests: [approvalId, questionId].map((id) => ({
    id,
    nodeId,
    providerTurnId: null,
    nativeRequestRef: null,
    kind: id === approvalId ? "command" : "user_input",
    status: "pending",
    responseCapability: { type: "message" },
    createdAt: v2Now,
    resolvedAt: null,
  })),
};

describe("ViewCode v2 presentation adapter", () => {
  it("keeps messages, tools, plans, checkpoints and native request correlation for the existing renderer", () => {
    const thread = viewCodeThread(projection);
    expect(thread.messages[0]?.text).toBe("Original request");
    expect(thread.messages[0]?.turnId).toBe(runId);
    expect(thread.proposedPlans[0]?.planMarkdown).toBe("Keep the original screens");
    expect(thread.checkpoints[0]).toMatchObject({
      turnId: runId,
      checkpointTurnCount: 3,
      files: [{ path: "file.ts", additions: 2, deletions: 1 }],
    });
    expect(thread.activities[0]).toMatchObject({
      kind: "tool.completed",
      payload: { toolCallId: command.id, command: "git status", output: "clean" },
    });
    // A running call reads as one, so the work log can show it live.
    const runningThread = viewCodeThread({
      ...projection,
      visibleTurnItems: projection.visibleTurnItems.map((row) =>
        row.item.id === command.id
          ? { ...row, item: { ...row.item, status: "running" as const } }
          : row,
      ),
    });
    expect(runningThread.activities[0]).toMatchObject({
      kind: "tool.updated",
      payload: { toolCallId: command.id, status: "running" },
    });
    const pending = derivePendingRequests(thread.activities);
    expect(pending.approvals[0]).toMatchObject({
      requestId: approvalId,
      requestKind: "command",
      detail: "Run the check?",
    });
    expect(pending.userInputs[0]).toMatchObject({
      requestId: questionId,
      dismissible: true,
      questions: [{ id: "choice" }],
    });
    const resolved = viewCodeThread({
      ...projection,
      runtimeRequests: projection.runtimeRequests.map((request) => ({
        ...request,
        status: "resolved",
      })),
    });
    expect(derivePendingRequests(resolved.activities)).toEqual({ approvals: [], userInputs: [] });
  });

  it("retains inherited conversation in visible order without duplicating local messages", () => {
    const inheritedUser: OrchestrationV2TurnItem = {
      ...base,
      threadId: ThreadId.make("parent"),
      id: TurnItemId.make("inherited-user"),
      type: "user_message",
      createdBy: "user",
      creationSource: "web",
      inputIntent: "turn_start",
      messageId: MessageId.make("z-user"),
      text: "Parent request",
      attachments: [],
    };
    const inheritedAssistant: OrchestrationV2TurnItem = {
      ...base,
      threadId: ThreadId.make("parent"),
      id: TurnItemId.make("inherited-assistant"),
      type: "assistant_message",
      messageId: MessageId.make("a-assistant"),
      text: "Parent answer",
      streaming: false,
    };
    const localUser: OrchestrationV2TurnItem = {
      ...base,
      id: TurnItemId.make("local-user"),
      type: "user_message",
      createdBy: "user",
      creationSource: "web",
      inputIntent: "turn_start",
      messageId: projection.messages[0]!.id,
      text: "Original request",
      attachments: [],
    };
    const thread = viewCodeThread({
      ...projection,
      visibleTurnItems: [inheritedUser, inheritedAssistant, localUser].map((item, position) => ({
        item,
        position,
        visibility: position < 2 ? "inherited" : "local",
        sourceThreadId: item.threadId,
        sourceItemId: item.id,
      })),
    });
    expect(thread.messages.map((message) => message.text)).toEqual([
      "Parent request",
      "Parent answer",
      "Original request",
    ]);
  });

  it("preserves ViewCode review and messaging activity payloads and separates the two goal features", () => {
    const activity = {
      id: EventId.make("activity:review"),
      turnId: null,
      kind: "viewcode.review.findings",
      tone: "info",
      summary: "Review complete",
      payload: { findings: ["one"] },
      createdAt: "2026-06-20T00:00:00.000Z",
    } as const;
    const notice: OrchestrationV2TurnItem = {
      ...base,
      id: TurnItemId.make("item:notice"),
      type: "system_notice",
      message: activity.summary,
      viewcodeActivity: activity,
    };
    const thread = viewCodeThread({
      ...projection,
      visibleTurnItems: [
        {
          item: notice,
          position: 0,
          visibility: "local",
          sourceThreadId: notice.threadId,
          sourceItemId: notice.id,
        },
      ],
    });
    expect(thread.activities).toEqual([activity]);
    const goal = {
      objective: "ViewCode objective",
      pausedAt: null,
      updatedAt: "2026-06-20T00:00:00.000Z",
    };
    const shell = viewCodeThreadShell({
      ...v2ThreadShell,
      parentThreadId: ThreadId.make("lead"),
      kind: "sidechat",
      viewcodeGoal: goal,
      debugMode: true,
      goal: { objective: "Native objective", status: "active" },
    });
    expect(shell).toMatchObject({
      parentThreadId: "lead",
      kind: "sidechat",
      goal,
      debugMode: true,
    });
  });

  // ViewCode: phones group chats under `parentThreadId`. A fork listed as a child vanished
  // from Home whenever the chat it was forked from was settled.
  it("lists a fork as its own chat and keeps agents and side chats under their parent", () => {
    const source = ThreadId.make("source");
    // The server sets both the lineage parent and the top-level parent on a fork.
    const child = (
      relationshipToParent: "fork" | "subagent",
      extra: { readonly sideChat?: true; readonly kind?: "sidechat" } = {},
    ) =>
      viewCodeThreadShell({
        ...v2ThreadShell,
        parentThreadId: source,
        ...(extra.kind ? { kind: extra.kind } : {}),
        lineage: {
          rootThreadId: source,
          parentThreadId: source,
          relationshipToParent,
          ...(extra.sideChat ? { sideChat: true } : {}),
        },
      }).parentThreadId;
    expect(child("fork")).toBe(null);
    expect(child("subagent")).toBe(source);
    expect(child("fork", { sideChat: true })).toBe(source);
    expect(child("fork", { kind: "sidechat" })).toBe(source);
  });

  // Mobile's feed caches are keyed by these objects; a fresh object per update re-derives the
  // whole work log and re-renders every row.
  describe("row identity across thread updates", () => {
    const reasoning: OrchestrationV2TurnItem = {
      ...base,
      id: TurnItemId.make("item:reasoning"),
      type: "reasoning",
      text: "Thinking",
      streaming: false,
    };
    const rows = [
      ...projection.visibleTurnItems,
      {
        ...projection.visibleTurnItems[0]!,
        item: reasoning,
        position: 4,
        sourceItemId: reasoning.id,
      },
    ];
    const first: OrchestrationV2ThreadProjection = { ...projection, visibleTurnItems: rows };
    /** The same data in new objects, so nothing is served from a cache. */
    const uncached = (source: OrchestrationV2ThreadProjection) =>
      viewCodeThread({
        ...source,
        messages: source.messages.map((message) => ({ ...message })),
        visibleTurnItems: source.visibleTurnItems.map((row) => ({
          ...row,
          item: { ...row.item },
        })),
      });

    it("keeps unchanged rows and lists, and converts a changed row again", () => {
      const before = viewCodeThread(first);
      // Another part of the thread changed: same rows, same lists.
      const renamed = viewCodeThread({ ...first, thread: { ...first.thread, title: "Renamed" } });
      expect(renamed.title).toBe("Renamed");
      expect(renamed.messages).toBe(before.messages);
      expect(renamed.activities).toBe(before.activities);

      const added = { ...first.messages[0]!, id: MessageId.make("message:reply"), text: "Reply" };
      const edited = { ...first.messages[0]!, text: "Edited request" };
      const next: OrchestrationV2ThreadProjection = {
        ...first,
        messages: [edited, added],
        visibleTurnItems: first.visibleTurnItems.map((row) =>
          row.item.id === command.id
            ? { ...row, item: { ...row.item, status: "running" as const } }
            : row,
        ),
      };
      const after = viewCodeThread(next);
      expect(after).toEqual(uncached(next));
      expect(after.messages.map((message) => message.text)).toEqual([
        "Thinking",
        "Edited request",
        "Reply",
      ]);
      expect(after.messages[0]).toBe(before.messages[0]);
      expect(after.messages[1]).not.toBe(before.messages[1]);
      expect(after.activities[0]).not.toBe(before.activities[0]);
      expect(after.activities[0]?.kind).toBe("tool.updated");
      expect(after.activities.slice(1)).toEqual(before.activities.slice(1));
      after.activities.slice(1).forEach((activity, index) => {
        expect(activity).toBe(before.activities[index + 1]);
      });
      // The earlier result is untouched.
      expect(before).toEqual(uncached(first));
    });

    it("converts a row again when an input outside the row changes", () => {
      const pending = viewCodeThread(first);
      const resolved = viewCodeThread({
        ...first,
        runtimeRequests: first.runtimeRequests.map((request) =>
          request.id === approvalId ? { ...request, status: "resolved" as const } : request,
        ),
      });
      expect(pending.activities.map((activity) => activity.kind)).toEqual([
        "tool.completed",
        "approval.requested",
        "user-input.requested",
      ]);
      expect(resolved.activities.map((activity) => activity.kind)).toEqual([
        "tool.completed",
        "approval.resolved",
        "user-input.requested",
      ]);
      expect(resolved.activities[2]).toBe(pending.activities[2]);
      expect(viewCodeThread(first).activities[1]?.kind).toBe("approval.requested");

      const inherited = viewCodeThread({
        ...first,
        visibleTurnItems: first.visibleTurnItems.map((row) => ({
          ...row,
          visibility: "inherited" as const,
        })),
      });
      expect(pending.messages[0]).not.toHaveProperty("inherited");
      expect(inherited.messages[0]).toMatchObject({ role: "reasoning", inherited: true });
      expect(viewCodeThread(first).messages[0]).not.toHaveProperty("inherited");
    });

    it("presents a projection once for the thread atom and the state atom", () => {
      const state = Atom.make(
        AsyncResult.success({
          ...EMPTY_ENVIRONMENT_THREAD_STATE,
          data: Option.some(first),
          status: "live" as const,
        }),
      );
      const details = createViewCodeThreadDetailAtoms(() => state);
      const ref = { environmentId: EnvironmentId.make("env"), threadId: first.thread.id };
      const registry = AtomRegistry.make();
      const release = [
        registry.mount(details.threadAtom(ref)),
        registry.mount(details.stateAtom(ref)),
      ];
      try {
        const thread = registry.get(details.threadAtom(ref));
        const presented = Option.getOrThrow(registry.get(details.stateAtom(ref)).data);
        expect(thread).toEqual({
          ...viewCodeThread(first),
          environmentId: ref.environmentId,
          projection: first,
        });
        // The proposed plans are built per conversion, so sharing them means one conversion.
        expect(thread?.proposedPlans).toBe(presented.proposedPlans);
        expect(registry.get(details.messagesAtom(ref))).toBe(presented.messages);
      } finally {
        release.forEach((unmount) => unmount());
        registry.dispose();
      }
    });
  });
});
