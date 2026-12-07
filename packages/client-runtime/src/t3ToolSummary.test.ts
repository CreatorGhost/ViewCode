import { describe, expect, it } from "vite-plus/test";

import { summarizeT3ToolCalls, type T3ToolSummaryCall } from "./t3ToolSummary.ts";

function completed(input: unknown, output?: unknown): T3ToolSummaryCall {
  return { input, output, outcome: "completed" };
}

describe("summarizeT3ToolCalls", () => {
  it.each([
    ["review-start", "Started 1 review", "Tried to start 1 review"],
    ["review-submit", "Recorded review findings 1 time", "Tried to record review findings 1 time"],
    ["review-post", "Posted review findings 1 time", "Tried to post review findings 1 time"],
    ["agent-list", "Listed agents 1 time", "Tried to list agents 1 time"],
    ["model-list", "Listed available models 1 time", "Tried to list available models 1 time"],
    ["goal-read", "Read the thread goal 1 time", "Tried to read the thread goal 1 time"],
    ["goal-update", "Updated the thread goal 1 time", "Tried to update the thread goal 1 time"],
    ["debug-read", "Read thread debug mode 1 time", "Tried to read thread debug mode 1 time"],
    [
      "debug-update",
      "Updated thread debug mode 1 time",
      "Tried to update thread debug mode 1 time",
    ],
  ] as const)(
    "describes completed and refused ViewCode %s calls truthfully",
    (action, done, failed) => {
      expect(summarizeT3ToolCalls(action, [completed({})])).toEqual({
        label: done,
        failedCount: 0,
      });
      expect(
        summarizeT3ToolCalls(action, [{ input: {}, output: undefined, outcome: "failed" }]),
      ).toEqual({
        label: failed,
        failedCount: 1,
      });
    },
  );

  it("excludes failed and unfinished sends even if the provider reports completed", () => {
    const calls: T3ToolSummaryCall[] = [
      completed({ threadId: "success" }, { messageId: "ok", threadId: "success" }),
      completed(
        { threadId: "failed" },
        { isError: true, structuredContent: { threadId: "failed" } },
      ),
      completed({ threadId: "failed" }, [
        { type: "text", text: JSON.stringify({ _tag: "OrchestratorMcpFailure" }) },
      ]),
      { input: { threadId: "cancelled" }, output: undefined, outcome: "unfinished" },
    ];
    expect(summarizeT3ToolCalls("thread-send", calls)).toEqual({
      label: "Sent 1 message to 1 thread",
      failedCount: 2,
    });
    expect(summarizeT3ToolCalls("thread-send", [calls[1]!])).toEqual({
      label: "Tried to send 1 message to 1 thread",
      failedCount: 1,
    });
  });

  it("does not confuse a child's failure or wait timeout with failure of the orchestration call", () => {
    const failedChild = { taskId: "task-1", status: "failed", summary: "command not found" };
    expect(
      summarizeT3ToolCalls("delegate", [completed({}, failedChild), completed({}, failedChild)]),
    ).toEqual({
      label: "Delegated 1 task",
      failedCount: 0,
    });
    expect(
      summarizeT3ToolCalls(
        "task-status",
        Array.from({ length: 4 }, () => completed({ taskId: "task-1" }, failedChild)),
      ).label,
    ).toBe("Checked task status 4 times");
    expect(
      summarizeT3ToolCalls("thread-wait", [
        completed({ threadId: "thread-1" }, { threadId: "thread-1", timedOut: true }),
      ]),
    ).toEqual({
      label: "Waited on 1 thread",
      failedCount: 0,
    });
  });
});
