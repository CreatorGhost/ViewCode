import type { SidebarThreadTreeNode } from "./threadTree.ts";

/**
 * The sidebar's Inbox: every listed chat across projects, grouped by what it
 * wants from the user. A chat moves as one with its agents, so an agent that
 * waits on the user lifts its whole chat into Needs you.
 */
export type InboxGroup = "needs-you" | "done" | "working" | "earlier";

export const INBOX_GROUPS: ReadonlyArray<InboxGroup> = ["needs-you", "done", "working", "earlier"];

export type InboxThreadState = {
  /** Waiting on an approval or an answer. */
  readonly needsUser: boolean;
  readonly working: boolean;
  readonly failed: boolean;
  /** Finished since the user last opened it. */
  readonly unseen: boolean;
};

function treeHas<T>(
  node: SidebarThreadTreeNode<T>,
  matches: (state: InboxThreadState) => boolean,
  stateOf: (thread: T) => InboxThreadState,
): boolean {
  return (
    matches(stateOf(node.thread)) || node.children.some((child) => treeHas(child, matches, stateOf))
  );
}

/**
 * A failure asks for the user until they open the chat; after that it is history like any other
 * read chat, or one old failure would hold the top of the inbox for good. Only the lead's own
 * finish counts as Done: its agents report to it, not to the user.
 */
export function resolveInboxGroup<T>(
  node: SidebarThreadTreeNode<T>,
  stateOf: (thread: T) => InboxThreadState,
): InboxGroup {
  if (treeHas(node, (state) => state.needsUser, stateOf)) return "needs-you";
  if (treeHas(node, (state) => state.working, stateOf)) return "working";
  const lead = stateOf(node.thread);
  if (!lead.unseen) return "earlier";
  return lead.failed ? "needs-you" : "done";
}

export type InboxGroups<T> = Readonly<Record<InboxGroup, ReadonlyArray<SidebarThreadTreeNode<T>>>>;

/** Chats in every group keep the order given, so callers sort once. */
export function groupInboxNodes<T>(
  nodes: ReadonlyArray<SidebarThreadTreeNode<T>>,
  stateOf: (thread: T) => InboxThreadState,
): InboxGroups<T> {
  const groups: Record<InboxGroup, SidebarThreadTreeNode<T>[]> = {
    "needs-you": [],
    done: [],
    working: [],
    earlier: [],
  };
  for (const node of nodes) groups[resolveInboxGroup(node, stateOf)].push(node);
  return groups;
}
