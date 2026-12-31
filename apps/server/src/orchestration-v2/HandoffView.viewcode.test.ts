// oxlint-disable effecttsgo/node-builtin-import -- reads this folder's own sources, no Effect runtime.
// ViewCode guards for "show what was sent": snapshots stay stripped, the owner's detail carries
// the prepared and delivered text, and delivery reports what the provider was given.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  ContextHandoffId,
  ProviderThreadId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import {
  type OrchestrationV2ContextHandoff,
  type OrchestrationV2HistoricalMessage,
  type OrchestrationV2ProviderThread,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { assert, describe, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { guestTurnItem } from "../guest/GuestShareService.ts";
import {
  deliverContextHandoffs,
  type SentHandoffContext,
  withoutSentContext,
} from "./ContextHandoffDelivery.ts";
import {
  projectHandoffForOwnerDetail,
  projectTurnItemForDetail,
  projectTurnItemForWire,
} from "./WireProjection.ts";

const decodeTurnItem = Schema.decodeUnknownSync(OrchestrationV2TurnItem);
const now = DateTime.makeUnsafe("2026-12-31T00:00:00Z");
const threadId = ThreadId.make("thread:handoff-view");
const base = {
  threadId,
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 1,
  status: "completed" as const,
  startedAt: now,
  completedAt: now,
  updatedAt: now,
};
const message = (
  id: string,
  role: "user" | "assistant",
  text: string,
): OrchestrationV2HistoricalMessage => ({
  itemId: TurnItemId.make(id),
  role,
  text,
  threadId,
  runId: RunId.make("run:source"),
  providerThreadId: ProviderThreadId.make("provider-thread:source"),
  status: "completed",
  kind: role === "user" ? "user_message" : "assistant_message",
});
const messages = [
  message("item:one", "user", "Add the refund endpoint."),
  message("item:two", "assistant", "SECRET_ASSISTANT_REPLY"),
];
const handoff: OrchestrationV2ContextHandoff = {
  id: ContextHandoffId.make("handoff:view"),
  threadId,
  targetRunId: RunId.make("run:target"),
  fromProviderThreadIds: [],
  toProviderThreadId: ProviderThreadId.make("provider-thread:target"),
  coveredRunOrdinals: { from: 1, to: 2 },
  strategy: "full_thread_summary",
  status: "ready",
  summaryMessageId: null,
  summaryText: "",
  history: { messages, coverage: "Earlier conversation.", omittedItems: 3 },
  delivery: { nativeThreadId: "native:target", status: "inline", itemIds: [messages[0]!.itemId] },
  createdByProviderInstanceId: null,
  createdAt: now,
  updatedAt: now,
};
const { delivery: _delivery, ...pending } = handoff;
const item = {
  ...base,
  id: TurnItemId.make("item:handoff"),
  title: "Provider handoff",
  type: "handoff" as const,
  contextHandoffId: handoff.id,
  fromProviderThreadIds: [],
  toProviderThreadId: handoff.toProviderThreadId,
  fromProviderInstanceIds: [ProviderInstanceId.make("claudeAgent")],
  toProviderInstanceId: ProviderInstanceId.make("codex"),
  strategy: "full_thread_summary" as const,
  summary: "PREPARED_PRIVATE_TEXT",
  sentText: "DELIVERED_PRIVATE_TEXT",
  sentAs: "inline" as const,
};

describe("handoff view", () => {
  it("keeps prepared and delivered text off snapshots and off the default detail", () => {
    for (const projected of [projectTurnItemForWire(item), projectTurnItemForDetail(item)]) {
      const json = JSON.stringify(projected);
      assert.notInclude(json, "PREPARED_PRIVATE_TEXT");
      assert.notInclude(json, "DELIVERED_PRIVATE_TEXT");
      // The row's size is a number; the text never rides along.
      assert.deepInclude(decodeTurnItem(projected), {
        type: "handoff",
        reason: "switch",
        sentWordCount: 1,
      });
    }
    assert.deepInclude(projectTurnItemForWire({ ...item, title: "Recovered context" }), {
      reason: "resume_fallback",
    });
  });

  it("gives the thread's own client what was prepared, what was sent and what was carried", () => {
    const detail = projectHandoffForOwnerDetail({ item, handoff });
    assert.deepInclude(decodeTurnItem(detail), {
      summary: "PREPARED_PRIVATE_TEXT",
      sentText: "DELIVERED_PRIVATE_TEXT",
      sentAs: "inline",
      delivered: true,
    });
    assert.deepEqual(detail.carriedOver, {
      messages: [
        { role: "user", preview: "Add the refund endpoint.", bytes: 24, sent: true },
        { role: "assistant", preview: "SECRET_ASSISTANT_REPLY", bytes: 22, sent: false },
      ],
      omittedItems: 3,
    });
    assert.isUndefined(detail.detailTruncated);

    // An old chat has only the prepared text, and a huge one is cut and says so.
    const { sentText: _sentText, sentAs: _sentAs, ...old } = item;
    const large = projectHandoffForOwnerDetail({
      item: { ...old, summary: "x".repeat(300_000) },
      handoff: undefined,
    });
    assert.isUndefined(large.sentText);
    // Still waiting for its message.
    assert.isFalse(projectHandoffForOwnerDetail({ item: old, handoff: pending }).delivered);
    assert.isTrue(
      projectHandoffForOwnerDetail({ item: old, handoff: { ...pending, status: "superseded" } })
        .delivered,
    );
    // A send that only reserved its place is not a delivery yet.
    const reserved = { ...handoff.delivery!, status: "pending" as const };
    assert.isFalse(
      projectHandoffForOwnerDetail({ item: old, handoff: { ...handoff, delivery: reserved } })
        .delivered,
    );
    // A row moved to a new run after a rewind drops what the rewound delivery saved on it.
    const rehomed = withoutSentContext({ ...item, carriedMessageCount: 2 });
    assert.doesNotHaveAnyKeys(rehomed, ["sentText", "sentAs", "carriedMessageCount"]);
    assert.isFalse(projectHandoffForOwnerDetail({ item: rehomed, handoff: pending }).delivered);
    assert.include(
      NodeFS.readFileSync(
        NodePath.join(import.meta.dirname, "ProviderTurnStartService.ts"),
        "utf8",
      ),
      "...withoutSentContext(prior),",
    );
    assert.isBelow(Buffer.byteLength(JSON.stringify(large), "utf8"), 256 * 1024);
    assert.isTrue(large.detailTruncated);
    assert.deepEqual(large.carriedOver, { messages: [] });
  });

  it("holds a finished compaction's summary for the detail request, and keeps a failure's reason", () => {
    const compaction = {
      ...base,
      id: TurnItemId.make("item:compaction"),
      title: "Context compacted",
      type: "compaction" as const,
      driver: ProviderDriverKind.make("claudeAgent"),
      summary: "WHAT_WAS_KEPT",
      beforeTokenCount: 182_000,
      afterTokenCount: 14_000,
    };
    const wire = projectTurnItemForWire(compaction);
    assert.notInclude(JSON.stringify(wire), "WHAT_WAS_KEPT");
    assert.deepInclude(decodeTurnItem(wire), { summaryOmitted: true, beforeTokenCount: 182_000 });
    assert.deepInclude(projectTurnItemForDetail(compaction), { summary: "WHAT_WAS_KEPT" });
    const failed = { ...compaction, status: "failed" as const };
    assert.deepInclude(projectTurnItemForWire(failed), { summary: "WHAT_WAS_KEPT" });
    const { summary: _summary, ...silent } = compaction;
    assert.doesNotHaveAnyKeys(projectTurnItemForWire(silent), ["summaryOmitted"]);
    // A guest's item request gets what the guest's stream got, never the summary.
    const guest = projectTurnItemForDetail(guestTurnItem(compaction));
    assert.notInclude(JSON.stringify(guest), "WHAT_WAS_KEPT");
    assert.deepInclude(guest, { summaryOmitted: true });
  });
});

describe("handoff delivery record", () => {
  const providerThread: OrchestrationV2ProviderThread = {
    id: handoff.toProviderThreadId,
    driver: ProviderDriverKind.make("codex"),
    providerInstanceId: ProviderInstanceId.make("codex"),
    providerSessionId: null,
    appThreadId: threadId,
    ownerNodeId: null,
    nativeThreadRef: {
      driver: ProviderDriverKind.make("codex"),
      strength: "strong",
      nativeId: "native:target",
    },
    nativeConversationHeadRef: null,
    status: "idle",
    firstRunOrdinal: null,
    lastRunOrdinal: null,
    handoffIds: [],
    forkedFrom: null,
    createdAt: now,
    updatedAt: now,
  };
  it.effect.each([{ native: true }, { native: false }])(
    "reports the text the provider took, and how (native=$native)",
    ({ native }) =>
      Effect.gen(function* () {
        const sent: Array<SentHandoffContext> = [];
        const result = yield* deliverContextHandoffs({
          handoffs: [pending],
          providerThread,
          budget: 16_000,
          alreadyDeliveredItemIds: new Set(),
          inject: () => Effect.succeed(native),
          persist: () => Effect.void,
          recordSent: (value) => Effect.sync(() => void sent.push(value)),
        });
        // Inline text counts as sent only once the provider accepted the prompt.
        assert.lengthOf(sent, native ? 1 : 0);
        yield* result.delivered;
        assert.lengthOf(sent, 1);
        assert.deepEqual(sent[0]!.handoffIds, [handoff.id]);
        assert.equal(sent[0]!.sentAs, native ? "injected" : "inline");
        assert.equal(sent[0]!.messageCount, 2);
        assert.include(sent[0]!.text, "Add the refund endpoint.");
        assert.include(sent[0]!.text, "SECRET_ASSISTANT_REPLY");
        if (!native) assert.equal(sent[0]!.text, result.context);
      }),
  );
});
