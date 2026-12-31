// ViewCode: a chat that moved from Claude to Codex, with one compaction that shares its summary
// and one that does not, plus what the detail request answers for each.
import {
  ContextHandoffId,
  MessageId,
  ProviderThreadId,
  RunId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";

import { threadWithHistory, type FakeThread } from "../fakeEnvironment";

const AT = DateTime.makeUnsafe("2026-03-17T19:12:28.000Z");
const CLAUDE = ProviderInstanceId.make("claudeAgent");
const CODEX = ProviderInstanceId.make("codex");
const HANDOFF_SENT = `Context handoff (full_thread_summary):
Earlier conversation from this chat.

User: Add the refund endpoint and tests.

Assistant: Added POST /refunds in api/refunds.ts with 6 passing tests.
- validates the amount and the order state
- partial refunds are allowed, one per order line
- the old /orders/:id/refund route still works

User: Keep the accounting team in the loop.

Assistant: Noted. Still open:
- a webhook that tells accounting about each refund
- a retry when the webhook endpoint is down
- docs for the new endpoint

User: Good. Do the webhook next.`;
export const COMPACTION_KEPT =
  "The user is adding a refund endpoint. POST /refunds exists and is tested.";

/** `waiting` leaves the handoff undelivered, as while its message is still queued. */
export function handoffThread(options?: { readonly waiting?: boolean }): {
  readonly thread: FakeThread;
  readonly details: Record<string, OrchestrationV2TurnItem>;
} {
  // Detail answers are cached by item, so the two chats keep separate ids.
  const name = options?.waiting ? "handoff-wait" : "handoff-view";
  const before = threadWithHistory(name, 1, {
    instanceId: CLAUDE,
    model: "claude-opus-4-6",
  });
  const id = before.id;
  const run = { ...before.runs[0]!, id: RunId.make(`${name}-run-codex`), ordinal: 2 };
  const base = (itemId: string, ordinal: number) => ({
    id: TurnItemId.make(itemId),
    threadId: id,
    runId: run.id,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal,
    status: "completed" as const,
    startedAt: AT,
    completedAt: AT,
    updatedAt: AT,
  });
  const handoff = {
    ...base(`${name}-handoff`, 10),
    title: "Provider handoff",
    type: "handoff" as const,
    contextHandoffId: ContextHandoffId.make(`${name}-record`),
    fromProviderThreadIds: [],
    toProviderThreadId: ProviderThreadId.make(`${name}-codex`),
    fromProviderInstanceIds: [CLAUDE],
    toProviderInstanceId: CODEX,
    fromModelSelections: [{ instanceId: CLAUDE, model: "claude-opus-4-6" }],
    toModel: "gpt-5.4",
    strategy: "full_thread_summary" as const,
    reason: "switch" as const,
    sentWordCount: HANDOFF_SENT.split(/\s+/u).length,
    ...(options?.waiting ? {} : { carriedMessageCount: 2 }),
  };
  const compaction = (itemId: string, ordinal: number, driver: string) => ({
    ...base(itemId, ordinal),
    title: "Context compacted",
    type: "compaction" as const,
    driver: ProviderDriverKind.make(driver),
    beforeTokenCount: 182_000,
    afterTokenCount: 14_000,
  });
  // Compactions of one run share a row, so the Claude one sits in the Claude run.
  const shared = {
    ...compaction(`${name}-compact-claude`, 5, "claudeAgent"),
    runId: before.runs[0]!.id,
  };
  const silent = compaction(`${name}-compact-codex`, 15, "codex");
  const thread: FakeThread = {
    ...before,
    modelSelection: { instanceId: CODEX, model: "gpt-5.4" },
    runs: [
      ...before.runs,
      {
        ...run,
        providerInstanceId: CODEX,
        modelSelection: { instanceId: CODEX, model: "gpt-5.4" },
        userMessageId: MessageId.make(`${name}-user-codex`),
        contextHandoffId: handoff.contextHandoffId,
      },
    ],
    items: [
      ...before.items,
      { ...shared, summaryOmitted: true },
      handoff,
      {
        ...base(`${name}-user-codex`, 11),
        title: null,
        type: "user_message",
        messageId: MessageId.make(`${name}-user-codex`),
        text: "Now add the accounting webhook.",
        attachments: [],
        inputIntent: "turn_start",
        createdBy: "user",
        creationSource: "web",
      },
      {
        ...base(`${name}-assistant-codex`, 12),
        title: null,
        type: "assistant_message",
        messageId: MessageId.make(`${name}-assistant-codex`),
        text: "Picking up: adding the accounting webhook.",
        streaming: false,
      },
      silent,
    ],
  };
  return {
    thread,
    details: {
      [handoff.id]: {
        ...handoff,
        summary: HANDOFF_SENT,
        ...(options?.waiting
          ? { delivered: false }
          : { sentText: HANDOFF_SENT, sentAs: "injected" as const, delivered: true }),
        carriedOver: {
          messages: [
            { role: "user", preview: "Add the refund endpoint and tests.", bytes: 34, sent: true },
            {
              role: "assistant",
              preview: "Added POST /refunds in api/refunds.ts",
              bytes: 2_180,
              sent: true,
            },
          ],
          omittedItems: 6,
          firstOmitted: { type: "command_execution", preview: "bun test api/refunds.test.ts" },
        },
      },
      [shared.id]: { ...shared, summary: COMPACTION_KEPT },
    },
  };
}
