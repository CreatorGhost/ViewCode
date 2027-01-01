import { describe, expect, it } from "vite-plus/test";
import {
  CheckpointId,
  CheckpointRef,
  CheckpointScopeId,
  ContextHandoffId,
  EnvironmentId,
  EventId,
  MessageId,
  NodeId,
  PlanId,
  ProviderThreadId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2ThreadShell,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { v2Now, v2Projection, v2ThreadShell } from "./state/orchestrationV2TestFixtures.ts";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "./state/threadState.ts";
import { derivePendingRequests } from "./pendingRequests.ts";
import {
  TURN_ITEM_CARD_ACTIVITY_KIND,
  hasUnseenCompletion,
  scopeThreadShell,
  turnItemCardOf,
  viewCodeThread,
  viewCodeThreadShell,
} from "./viewcodeThread.ts";
import { foldUserInputActivities } from "./viewcodeWorkLog/userInput.ts";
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
    // The plan is an activity at its place in the turn, carrying its row for the phone's card.
    expect(thread.activities[1]?.kind).toBe(TURN_ITEM_CARD_ACTIVITY_KIND);
    expect(turnItemCardOf(thread.activities[1]!)).toBe(projection.visibleTurnItems[1]);
    expect(turnItemCardOf(thread.activities[0]!)).toBeNull();
    expect(viewCodeThread({ ...projection }).activities[1]).toBe(thread.activities[1]);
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

  // ViewCode: a fork's notice was a tool row with no way back to the source, and a message
  // fork ("Fork from here"), which copies its history, had no notice at all.
  it("presents a fork's source as a notice that names the chat to open", () => {
    const source = ThreadId.make("source");
    const { providerThreadId: _providerThreadId, ...markerBase } = base;
    const marker: OrchestrationV2TurnItem = {
      ...markerBase,
      id: TurnItemId.make("turn-item:fork:target"),
      runId: null,
      nodeId: null,
      type: "fork",
      source: { type: "run", threadId: source, runId },
      targetThreadId: v2Projection.thread.id,
    };
    const forkOf = (projection: OrchestrationV2ThreadProjection) =>
      viewCodeThread(projection).activities.map(({ kind, summary, payload }) => ({
        kind,
        summary,
        payload,
      }));
    const notice = {
      kind: "viewcode.fork",
      summary: "Forked from conversation",
      payload: { threadId: source, direction: "from" },
    };
    expect(
      forkOf({
        ...v2Projection,
        visibleTurnItems: [
          {
            position: 0,
            visibility: "synthetic",
            sourceThreadId: v2Projection.thread.id,
            sourceItemId: marker.id,
            item: marker,
          },
        ],
      }),
    ).toEqual([notice]);
    const messageFork: OrchestrationV2ThreadProjection = {
      ...v2Projection,
      thread: {
        ...v2Projection.thread,
        viewcodeMessageFork: {
          sourceThreadId: source,
          messageId: MessageId.make("source-message"),
          turnItemId: TurnItemId.make("source-item"),
        },
      },
    };
    expect(forkOf(messageFork)).toEqual([notice]);
    // The feed's row caches key on the activity object.
    expect(viewCodeThread(messageFork).activities[0]).toBe(
      viewCodeThread({ ...messageFork, thread: { ...messageFork.thread } }).activities[0],
    );
    expect(forkOf(v2Projection)).toEqual([]);
  });

  // ViewCode: the server wakes a lead with a user-role message holding the child's report under
  // a line of task and thread ids. Phones drew it as a bubble the user had typed.
  it("presents a delegated agent's report as a report row without ids, never a user message", () => {
    const taskId = NodeId.make("node:delegated-task:command%3Amcp%3A1");
    const child = ThreadId.make("thread:delegated-task:command%3A1");
    const wake = {
      ...projection.messages[0]!,
      id: MessageId.make("message:wake"),
      createdBy: "agent" as const,
      creationSource: "server" as const,
      delegatedCompletion: { parentRunId: runId, generation: 1, taskIds: [taskId] },
    };
    const notice: OrchestrationV2TurnItem = {
      ...base,
      id: TurnItemId.make("item:wake"),
      type: "notification",
      source: { kind: "delegated_task", taskIds: [taskId], childThreadId: child },
      outcome: "completed",
      summary: 'Delegated task "Verify words" completed',
    };
    const withWake = (text: string, withNotice = true): OrchestrationV2ThreadProjection => ({
      ...projection,
      messages: [...projection.messages, { ...wake, text }],
      visibleTurnItems: withNotice
        ? [
            ...projection.visibleTurnItems,
            {
              ...projection.visibleTurnItems[0]!,
              item: notice,
              position: 9,
              sourceItemId: notice.id,
            },
          ]
        : projection.visibleTurnItems,
    });
    const table = "| Word | Meaning |\n| --- | --- |\n| a | b |";
    const current = viewCodeThread(
      withWake(
        `Delegated task "Verify words" [completed] in child thread ${child} (…%3A1):\n${table}`,
      ),
    );
    const report = current.messages.find((message) => message.id === wake.id);
    expect(report).toMatchObject({
      role: "system",
      text: table,
      agentReport: {
        summary: 'Delegated task "Verify words" completed',
        agents: [{ threadId: child }],
      },
    });
    expect(current.latestUserMessageAt).toBe(current.messages[0]!.createdAt);
    // The report row replaces the notice, so the result is not announced twice.
    expect(current.activities.some((activity) => activity.kind === "runtime.notice")).toBe(false);

    // An older server's wording, on a thread whose notice is not loaded.
    const older = viewCodeThread(
      withWake(
        `Delegated task ${taskId} (Verify words) in child thread ${child} [completed]:\n${table}`,
        false,
      ),
    ).messages.find((message) => message.id === wake.id);
    expect(older?.text).toBe(table);
    expect(older?.agentReport?.summary).toBe('Delegated task "Verify words" completed');

    // Any other wake the server writes is its notice alone.
    const { delegatedCompletion: _cohort, ...plainWake } = wake;
    const other = viewCodeThread({
      ...projection,
      messages: [
        ...projection.messages,
        {
          ...plainWake,
          text: "A pull request changed",
          notification: {
            source: { kind: "system" },
            outcome: "updated",
            summary: "Pull request updated",
          },
        },
      ],
    });
    expect(other.messages.map((message) => message.id)).toEqual([projection.messages[0]!.id]);
  });

  // ViewCode: a child's question wakes the lead with the same source kind as a finished report.
  // Its text is instructions for the model; drawn as a report it also hid the clean notice.
  it("leaves a delegated agent's question as its notice and keeps a report to the child's words", () => {
    const taskId = NodeId.make("node:delegated-task:command%3Amcp%3A1");
    const otherTaskId = NodeId.make("node:delegated-task:command%3Amcp%3A2");
    const child = ThreadId.make("thread:delegated-task:command%3A1");
    const remote = { environmentId: EnvironmentId.make("env-remote"), threadId: child, title: "B" };
    const wake = {
      ...projection.messages[0]!,
      createdBy: "agent" as const,
      creationSource: "server" as const,
    };
    const notification = (
      id: string,
      fields: Pick<
        Extract<OrchestrationV2TurnItem, { type: "notification" }>,
        "source" | "outcome" | "summary" | "threads"
      >,
    ) => {
      const item: OrchestrationV2TurnItem = {
        ...base,
        id: TurnItemId.make(id),
        type: "notification",
        ...fields,
      };
      return { ...projection.visibleTurnItems[0]!, item, position: 9, sourceItemId: item.id };
    };
    const question = notification("item:question-wake", {
      source: { kind: "delegated_task", taskIds: [taskId], childThreadId: child },
      outcome: "updated",
      summary: 'Delegated task "Verify words" has a question',
    });
    const asked = viewCodeThread({
      ...projection,
      messages: [
        ...projection.messages,
        {
          ...wake,
          id: MessageId.make("message:question-wake"),
          text: `Delegated task ${taskId} asked a question and is still working. Read it with t3_pending_request action read.`,
          notification: {
            source:
              question.item.type === "notification" ? question.item.source : { kind: "system" },
            outcome: "updated",
            summary: 'Delegated task "Verify words" has a question',
          },
        },
      ],
      visibleTurnItems: [...projection.visibleTurnItems, question],
    });
    expect(asked.messages.map((message) => message.id)).toEqual([projection.messages[0]!.id]);
    expect(
      asked.activities
        .filter((activity) => activity.kind === "runtime.notice")
        .map((a) => a.summary),
    ).toEqual(['Delegated task "Verify words" has a question']);

    // A grouped report from a linked machine: the question preface is dropped, only the two
    // server headers are rewritten, and a look-alike line of the child's own stays as written.
    const own = "Delegated task notes for the reader:";
    const grouped = notification("item:grouped", {
      source: { kind: "delegated_task", taskIds: [taskId, otherTaskId] },
      outcome: "completed",
      summary: "2 delegated tasks finished",
      threads: [remote, { threadId: ThreadId.make("thread:other") }],
    });
    const report = viewCodeThread({
      ...projection,
      messages: [
        ...projection.messages,
        {
          ...wake,
          id: MessageId.make("message:grouped"),
          delegatedCompletion: {
            parentRunId: runId,
            generation: 1,
            taskIds: [taskId, otherTaskId],
          },
          text:
            `Delegated task (…%3A1) left a question open. Use t3_pending_request with {"requestId":"r"} for both actions.\n\n` +
            `Delegated task "A" [completed] (…%3A1):\nfirst\n${own}\n\n${own}\n\n` +
            `Delegated task "B" [failed] (…%3A2):\nsecond`,
        },
      ],
      // The question notice of the same task must not be taken for the report's notice.
      visibleTurnItems: [...projection.visibleTurnItems, question, grouped],
    }).messages.find((message) => message.id === "message:grouped");
    expect(report?.text).toBe(
      `**A** (completed)\nfirst\n${own}\n\n${own}\n\n**B** (failed)\nsecond`,
    );
    expect(report?.agentReport).toEqual({
      summary: "2 delegated tasks finished",
      agents: [remote, { threadId: ThreadId.make("thread:other") }],
    });
  });

  it("names a finished compaction and a handoff's models instead of bare tool rows", () => {
    const compaction: OrchestrationV2TurnItem = {
      ...base,
      id: TurnItemId.make("item:compaction"),
      type: "compaction",
      driver: null,
      beforeTokenCount: 899_000,
      afterTokenCount: 19_000,
    };
    const handoff: OrchestrationV2TurnItem = {
      ...base,
      id: TurnItemId.make("item:handoff"),
      type: "handoff",
      contextHandoffId: ContextHandoffId.make("handoff:1"),
      fromProviderThreadIds: [],
      toProviderThreadId: ProviderThreadId.make("provider-thread:to"),
      fromProviderInstanceIds: [ProviderInstanceId.make("codex")],
      toProviderInstanceId: ProviderInstanceId.make("claude"),
      fromModelSelections: [{ instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" }],
      toModel: "claude-fable-5-2",
      strategy: "full_thread_summary",
    };
    const thread = viewCodeThread({
      ...projection,
      visibleTurnItems: [compaction, handoff].map((item, position) => ({
        ...projection.visibleTurnItems[0]!,
        item,
        position,
        sourceItemId: item.id,
      })),
    });
    expect(thread.activities).toMatchObject([
      { kind: "context-compaction", summary: "Compacted context 899K → 19K tokens" },
      {
        kind: "viewcode.handoff",
        payload: {
          from: { model: "gpt-5.4", instanceId: "codex" },
          to: { model: "claude-fable-5-2", instanceId: "claude" },
        },
      },
    ]);
  });

  it("puts a question's answer where the work log reads it", () => {
    const answered: OrchestrationV2TurnItem = {
      ...question,
      status: "completed",
      questionAnswer: {
        requestId: questionId,
        answers: { choice: "keep" },
        attachmentsByQuestionId: {},
      },
    };
    const thread = viewCodeThread({
      ...projection,
      runtimeRequests: [],
      visibleTurnItems: projection.visibleTurnItems.map((row) =>
        row.item.id === question.id ? { ...row, item: answered } : row,
      ),
    });
    const folded = foldUserInputActivities(thread.activities).find(
      (activity) => activity.kind === "user-input.answer-submitted",
    );
    expect(folded).toMatchObject({
      summary: "User input submitted",
      payload: { requestId: questionId, answers: { choice: "Keep" } },
    });
  });

  it("asks for input while background work waits on the user, like the native shell", () => {
    const waiting = viewCodeThreadShell({
      ...v2ThreadShell,
      pendingBackgroundTasks: [{ taskId: "task:sign-in", kind: "command", needsUserAction: true }],
    });
    expect(waiting.hasPendingUserInput).toBe(true);
    expect(viewCodeThreadShell(v2ThreadShell).hasPendingUserInput).toBe(false);
  });

  it("marks a chat that finished after the user last opened it, as web's Done does", () => {
    const at = (time: string) => DateTime.makeUnsafe(`2026-06-20T${time}.000Z`);
    const finished = {
      ...v2ThreadShell,
      latestRunId: runId,
      status: "completed" as const,
      latestRunCompletedAt: at("10:00:00"),
    };
    const shell = (fields: Partial<OrchestrationV2ThreadShell>) =>
      scopeThreadShell(EnvironmentId.make("env:unseen"), { ...finished, ...fields });
    const visitedBefore = shell({ lastVisitedAt: at("09:00:00") });
    expect(visitedBefore.lastVisitedAt).toBe("2026-06-20T09:00:00.000Z");
    expect(hasUnseenCompletion(visitedBefore)).toBe(true);
    // Opening the chat moves the watermark past the completion.
    expect(hasUnseenCompletion(shell({ lastVisitedAt: at("10:00:01") }))).toBe(false);
    // Never opened, still running, or stopped by the user: nothing to mark.
    expect(hasUnseenCompletion(shell({ lastVisitedAt: null }))).toBe(false);
    expect(
      hasUnseenCompletion(
        shell({ lastVisitedAt: at("09:00:00"), status: "running", latestRunCompletedAt: null }),
      ),
    ).toBe(false);
    expect(
      hasUnseenCompletion(shell({ lastVisitedAt: at("09:00:00"), status: "interrupted" })),
    ).toBe(false);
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
        TURN_ITEM_CARD_ACTIVITY_KIND,
        "approval.requested",
        "user-input.requested",
      ]);
      expect(resolved.activities.map((activity) => activity.kind)).toEqual([
        "tool.completed",
        TURN_ITEM_CARD_ACTIVITY_KIND,
        "approval.resolved",
        "user-input.requested",
      ]);
      expect(resolved.activities[3]).toBe(pending.activities[3]);
      expect(viewCodeThread(first).activities[2]?.kind).toBe("approval.requested");

      const inherited = viewCodeThread({
        ...first,
        visibleTurnItems: first.visibleTurnItems.map((row) => ({
          ...row,
          visibility: "inherited" as const,
        })),
      });
      expect(pending.messages[0]).not.toHaveProperty("inherited");
      expect(inherited.messages[0]).toMatchObject({ role: "reasoning", inherited: true });
      // A card answers only in its own thread, so the row's visibility is part of what it shows.
      expect(turnItemCardOf(inherited.activities[1]!)?.visibility).toBe("inherited");
      expect(turnItemCardOf(viewCodeThread(first).activities[1]!)?.visibility).toBe("local");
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
