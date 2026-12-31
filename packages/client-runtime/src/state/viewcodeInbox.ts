import type { EnvironmentThreadShell as UpstreamThreadShell } from "./models.ts";
import {
  createInboxReturnTracker,
  sortInboxThreadsByReturn,
  sortWorkingThreadsBySend,
} from "./threadInbox.ts";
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
function resolveInboxGroup<T>(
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

/**
 * T3 Code's own inbox rules, applied to ViewCode's groups: a chat goes to the top when it comes
 * back, and one that stops working stays in Working for a moment, so a continuation does not
 * make it hop to Done and back. Subscribe: that moment ends on a timer.
 */
export const inboxReturns = createInboxReturnTracker();

/** ViewCode decides what works and what waits; T3 Code's tracker then times and orders it. */
function withInboxState<T extends UpstreamThreadShell>(thread: T, state: InboxThreadState): T {
  return {
    ...thread,
    hasPendingApprovals: state.needsUser,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    remoteWorking: state.working,
    runtime: null,
  };
}

/** `_version` is the tracker's snapshot: it ties a memoized call to the subscription. */
export function arrangeInbox<T extends UpstreamThreadShell>(
  nodes: ReadonlyArray<SidebarThreadTreeNode<T>>,
  stateOf: (thread: T) => InboxThreadState,
  _version: number,
): InboxGroups<T> {
  const states = new Map<T, InboxThreadState>();
  const upstream = new Map<T, T>();
  const visit = (node: SidebarThreadTreeNode<T>) => {
    const state = stateOf(node.thread);
    states.set(node.thread, state);
    upstream.set(node.thread, withInboxState(node.thread, state));
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  const seen = inboxReturns.observe([...upstream.values()]);
  const groups = groupInboxNodes(nodes, (thread) => ({
    ...states.get(thread)!,
    working: seen.isWorking(upstream.get(thread)!),
  }));
  const ordered = (group: InboxGroup, sort: (threads: ReadonlyArray<T>) => ReadonlyArray<T>) => {
    const nodeOf = new Map(groups[group].map((node) => [upstream.get(node.thread)!, node]));
    return sort([...nodeOf.keys()]).map((thread) => nodeOf.get(thread)!);
  };
  const byReturn = (threads: ReadonlyArray<T>) =>
    sortInboxThreadsByReturn(threads, seen.returnedAt);
  return {
    "needs-you": ordered("needs-you", byReturn),
    done: ordered("done", byReturn),
    working: ordered("working", sortWorkingThreadsBySend),
    earlier: ordered("earlier", byReturn),
  };
}
