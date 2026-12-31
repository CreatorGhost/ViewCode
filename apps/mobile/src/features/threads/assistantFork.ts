import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/models";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { isForkComposerCommand } from "@t3tools/shared/composerTrigger";

type Rows = ReadonlyArray<ThreadStructureVisibleTurnItem>;

// One pass per row list, shared by every reply's fork button.
const repliesByRows = new WeakMap<Rows, ReadonlyMap<string, ThreadStructureVisibleTurnItem>>();

/**
 * The timeline row behind a reply the feed draws. The feed only holds the message; the row knows
 * the run a fork starts from and, for a reply inherited from another chat, the chat that owns it.
 */
export function assistantReplyRow(
  rows: Rows,
  messageId: MessageId,
): ThreadStructureVisibleTurnItem | null {
  let replies = repliesByRows.get(rows);
  if (replies === undefined) {
    const next = new Map<string, ThreadStructureVisibleTurnItem>();
    for (const row of rows) {
      if (row.item.type === "assistant_message") next.set(row.item.messageId, row);
    }
    replies = next;
    repliesByRows.set(rows, replies);
  }
  return replies.get(messageId) ?? null;
}

/**
 * Whether a send is the `/fork` command, which the composer runs itself. With attachments the
 * user is sending a prompt, and a pending approval or question owns the composer.
 */
export function draftRunsFork(input: {
  readonly text: string;
  readonly attachmentCount: number;
  readonly canOperate: boolean;
  readonly awaitingUser: boolean;
}): boolean {
  return (
    input.canOperate &&
    !input.awaitingUser &&
    input.attachmentCount === 0 &&
    isForkComposerCommand(input.text)
  );
}
