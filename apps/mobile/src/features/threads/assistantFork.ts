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
 * What a send of the `/fork` command does: the composer runs it itself, and while a pending
 * approval or question owns the composer it is refused. The command is never sent to the agent
 * as a prompt. Null for any other send; with attachments the user is sending a prompt.
 */
export function draftForkAction(input: {
  readonly text: string;
  readonly attachmentCount: number;
  readonly canOperate: boolean;
  readonly awaitingUser: boolean;
}): "run" | "blocked" | null {
  if (!input.canOperate || input.attachmentCount !== 0 || !isForkComposerCommand(input.text))
    return null;
  return input.awaitingUser ? "blocked" : "run";
}

/** The draft once `/fork` has run: text typed while the fork was loading is kept. */
export function draftAfterFork(draft: string): string {
  return isForkComposerCommand(draft) ? "" : draft;
}

/**
 * Runs one fork at a time. The guard is set before `run` awaits anything, so a second Send while
 * history is still paging in cannot start a second fork.
 */
export function createForkGate() {
  let running = false;
  return async (run: () => Promise<void>): Promise<void> => {
    if (running) return;
    running = true;
    try {
      await run();
    } finally {
      running = false;
    }
  };
}
