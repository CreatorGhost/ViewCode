import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/models";
import { MessageId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import {
  assistantReplyRow,
  createForkGate,
  draftAfterFork,
  draftForkAction,
} from "./assistantFork";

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

// ViewCode: a typed `/fork` was sent to the agent as a prompt, also while a request waited.
it("runs a typed /fork itself and never sends it, refusing while a request waits", () => {
  const draft = { text: " /Fork ", attachmentCount: 0, canOperate: true, awaitingUser: false };
  expect(draftForkAction(draft)).toBe("run");
  expect(draftForkAction({ ...draft, awaitingUser: true })).toBe("blocked");
  expect(draftForkAction({ ...draft, text: "/fork this idea" })).toBeNull();
  expect(draftForkAction({ ...draft, attachmentCount: 1 })).toBeNull();
  expect(draftForkAction({ ...draft, canOperate: false })).toBeNull();
});

// ViewCode: a second Send while history paged in forked twice, and the finished fork emptied a
// draft the user had typed over the command.
it("forks once per send and keeps text typed while the fork loads", async () => {
  const gate = createForkGate();
  let release!: () => void;
  const loading = new Promise<void>((resolve) => {
    release = resolve;
  });
  let forks = 0;
  const run = async () => {
    await loading;
    forks += 1;
  };
  const first = gate(run);
  await gate(run);
  release();
  await first;
  expect(forks).toBe(1);
  await gate(run);
  expect(forks).toBe(2);

  expect(draftAfterFork(" /fork ")).toBe("");
  expect(draftAfterFork("a new thought")).toBe("a new thought");
});
