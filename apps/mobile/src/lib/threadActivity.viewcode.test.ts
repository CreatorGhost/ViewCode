import {
  MessageId,
  NodeId,
  RunId,
  ThreadId,
  TurnId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { viewCodeThread } from "@t3tools/client-runtime/viewcodeThread";
import { describe, expect, it } from "vite-plus/test";

import {
  v2Now,
  v2Projection,
} from "../../../../packages/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { findLastUserMessageIndex } from "../features/threads/agentChatter";
import {
  buildThreadFeed,
  deriveThreadFeedPresentation,
  forkDividerLabel,
  isDividerActivityGroup,
} from "./threadActivity";

const base = {
  threadId: v2Projection.thread.id,
  runId: RunId.make("run:mobile-v2"),
  nodeId: null,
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

describe("ViewCode mobile feed over kept rows", () => {
  // viewCodeThread keeps an unchanged row's object across updates, so the feed's identity caches
  // now hit. What they return must be what a build from scratch returns.
  it("builds the same feed from rows kept across updates as from fresh rows", () => {
    const turnId = TurnId.make(base.runId);
    const message = (id: string, role: "user" | "assistant", text: string, streaming = false) => ({
      id: MessageId.make(id),
      threadId: v2Projection.thread.id,
      runId: base.runId,
      nodeId: null,
      role,
      text,
      attachments: [],
      streaming,
      createdAt: v2Now,
      updatedAt: v2Now,
      createdBy: role === "user" ? ("user" as const) : ("agent" as const),
      creationSource: "mobile" as const,
    });
    const item = (id: string, fields: object) =>
      ({ ...base, id: TurnItemId.make(id), ...fields }) as OrchestrationV2TurnItem;
    const visible = (items: ReadonlyArray<OrchestrationV2TurnItem>) =>
      items.map((entry, position) => ({
        item: entry,
        position,
        visibility: "local" as const,
        sourceThreadId: entry.threadId,
        sourceItemId: entry.id,
      }));
    const prompt = message("prompt", "user", "Fix the build");
    const status = item("status", { type: "command_execution", input: "git status", output: "" });
    const thought = item("thought", { type: "reasoning", text: "Looking", streaming: false });
    const running = item("build", {
      type: "command_execution",
      input: "vp build",
      output: "",
      status: "running",
      completedAt: null,
    });
    const built = { ...running, status: "completed", output: "ok", completedAt: v2Now };
    const edit = item("edit", {
      type: "file_change",
      fileName: "src/a.ts",
      additions: 1,
      deletions: 0,
    });
    const first = visible([status, thought, running]);
    const steps: ReadonlyArray<OrchestrationV2ThreadProjection> = [
      { ...v2Projection, messages: [prompt], visibleTurnItems: first },
      // Only the running command changed.
      {
        ...v2Projection,
        messages: [prompt],
        visibleTurnItems: [first[0]!, first[1]!, { ...first[2]!, item: built as typeof running }],
      },
      // A new row and a streaming reply; every earlier row is kept.
      {
        ...v2Projection,
        messages: [prompt, message("reply", "assistant", "Do", true)],
        visibleTurnItems: [
          first[0]!,
          first[1]!,
          { ...first[2]!, item: built as typeof running },
          ...visible([edit]).map((row) => ({ ...row, position: 3 })),
        ],
      },
    ];
    const fresh = (projection: OrchestrationV2ThreadProjection) =>
      viewCodeThread({
        ...projection,
        messages: projection.messages.map((entry) => ({ ...entry })),
        visibleTurnItems: projection.visibleTurnItems.map((row) => ({
          ...row,
          item: { ...row.item },
        })),
      });
    const plain = (thread: ReturnType<typeof viewCodeThread>, working: boolean) => {
      const feed = buildThreadFeed(thread);
      const latestTurn = {
        turnId,
        state: working ? ("running" as const) : ("completed" as const),
        startedAt: thread.createdAt,
        completedAt: working ? null : thread.createdAt,
      };
      const presented = deriveThreadFeedPresentation(
        feed,
        latestTurn,
        new Set([turnId]),
        new Set(),
        working ? thread.createdAt : null,
      );
      return JSON.parse(
        JSON.stringify([feed, presented], (key, value: unknown) =>
          key === "activity" && typeof value === "object" && value !== null
            ? {
                ...value,
                fullDetail: (value as { getFullDetail(): unknown }).getFullDetail(),
                copyText: (value as { getCopyText(): unknown }).getCopyText(),
              }
            : value,
        ),
      ) as unknown;
    };
    let previous: ReturnType<typeof viewCodeThread> | null = null;
    for (const projection of steps) {
      const kept = viewCodeThread(projection);
      for (const working of [true, false]) {
        expect(plain(kept, working)).toEqual(plain(fresh(projection), working));
      }
      if (previous !== null) expect(kept.messages[0]).toBe(previous.messages[0]);
      previous = kept;
    }
    expect(JSON.stringify(plain(previous!, false))).toContain("src/a.ts");
  });

  // A fork's notice was a tool row inside a work group, with no way back to the source; a
  // message fork had none. It is a divider of its own, after the copied history.
  it("draws where a fork came from as its own divider that names the source", () => {
    const source = ThreadId.make("source");
    const copied: OrchestrationV2TurnItem = {
      ...base,
      runId: null,
      id: TurnItemId.make("fork:copied"),
      type: "user_message",
      messageId: MessageId.make("fork:copied-message"),
      text: "Earlier question",
      attachments: [],
      inputIntent: "turn_start",
      createdBy: "user",
      creationSource: "web",
    };
    const feed = buildThreadFeed(
      viewCodeThread({
        ...v2Projection,
        thread: {
          ...v2Projection.thread,
          viewcodeMessageFork: {
            sourceThreadId: source,
            messageId: MessageId.make("source-message"),
            turnItemId: TurnItemId.make("source-item"),
          },
        },
        visibleTurnItems: [
          {
            position: 0,
            visibility: "local",
            sourceThreadId: v2Projection.thread.id,
            sourceItemId: copied.id,
            item: copied,
          },
        ],
      }),
    );
    const rows = deriveThreadFeedPresentation(feed, null, new Set());
    expect(rows.map((row) => row.type)).toEqual(["message", "activity-group"]);
    const divider = rows[1]!;
    if (divider.type !== "activity-group") throw new Error("expected the fork divider");
    expect(isDividerActivityGroup(divider)).toBe(true);
    const fork = divider.activities[0]!.workEntry.fork!;
    expect(fork).toEqual({ threadId: source, direction: "from" });
    expect(forkDividerLabel(fork, " Fix login ")).toBe("Forked from Fix login");
    expect(forkDividerLabel(fork, null)).toBe("Forked from conversation");
  });

  // A lead's phone drew a finished agent's report as a bubble the user had typed, ids and all.
  it("keeps a delegated agent's report in the feed as a report row, not the user's message", () => {
    const taskId = NodeId.make("node:delegated-task:1");
    const feed = buildThreadFeed(
      viewCodeThread({
        ...v2Projection,
        messages: [
          {
            id: MessageId.make("wake"),
            threadId: v2Projection.thread.id,
            runId: base.runId,
            nodeId: null,
            role: "user",
            text: `Delegated task "Verify words" [completed] (…ed-1):\nAll **12** words check out.`,
            attachments: [],
            streaming: false,
            createdAt: v2Now,
            updatedAt: v2Now,
            createdBy: "agent",
            creationSource: "server",
            delegatedCompletion: { parentRunId: base.runId, generation: 1, taskIds: [taskId] },
          },
        ],
      }),
    );
    expect(feed).toHaveLength(1);
    const [entry] = feed;
    expect(entry?.type === "message" ? entry.message : null).toMatchObject({
      role: "system",
      text: "All **12** words check out.",
      agentReport: { summary: 'Delegated task "Verify words" completed' },
    });
    expect(findLastUserMessageIndex(feed)).toBe(-1);
  });
});
