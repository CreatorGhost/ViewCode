import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/models";
import { MessageId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { assistantReplyRow, draftRunsFork } from "./assistantFork";

// ViewCode: the phone had no "Fork from this response". Its feed draws messages, so the button
// finds the reply's timeline row for the run to fork and the chat that owns it.
it("finds the row a reply forks from, including one inherited from another chat", () => {
  const row = (id: string, type: "assistant_message" | "user_message", source: string) =>
    ({
      position: 0,
      visibility: source === "here" ? "local" : "inherited",
      sourceThreadId: ThreadId.make(source),
      sourceItemId: TurnItemId.make(`item-${id}`),
      item: { type, messageId: MessageId.make(id), runId: RunId.make(`run-${id}`) },
    }) as unknown as ThreadStructureVisibleTurnItem;
  const rows = [
    row("inherited-reply", "assistant_message", "source"),
    row("question", "user_message", "here"),
    row("reply", "assistant_message", "here"),
  ];
  expect(assistantReplyRow(rows, MessageId.make("reply"))).toBe(rows[2]);
  expect(assistantReplyRow(rows, MessageId.make("inherited-reply"))?.sourceThreadId).toBe("source");
  expect(assistantReplyRow(rows, MessageId.make("question"))).toBeNull();
  expect(assistantReplyRow(rows, MessageId.make("unknown"))).toBeNull();
});

// ViewCode: a typed `/fork` was sent to the agent as a prompt.
it("runs a typed /fork itself, but sends it on with attachments or while a request waits", () => {
  const draft = { text: " /Fork ", attachmentCount: 0, canOperate: true, awaitingUser: false };
  expect(draftRunsFork(draft)).toBe(true);
  expect(draftRunsFork({ ...draft, text: "/fork this idea" })).toBe(false);
  expect(draftRunsFork({ ...draft, attachmentCount: 1 })).toBe(false);
  expect(draftRunsFork({ ...draft, awaitingUser: true })).toBe(false);
  expect(draftRunsFork({ ...draft, canOperate: false })).toBe(false);
});
