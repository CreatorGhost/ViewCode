import type { EnvironmentThreadShell } from "@t3tools/client-runtime/viewcodeThread";

import { isSideChatThread } from "@t3tools/client-runtime/state/sidechat";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import {
  resolveSettledThreadTimestamp,
  sortActiveThreadsByOrderKey,
  sortPinnedThreadsByOrderKey,
} from "@t3tools/client-runtime/viewcodeThreadSort";
import {
  buildSidebarThreadTree,
  flattenSidebarThreadNode,
  partitionThreadTreeNodes,
  selectThreadTreeSearchMatches,
  type SidebarThreadTreeNode,
} from "@t3tools/client-runtime/state/thread-tree";
import { formatSubagentModelLabel } from "@t3tools/client-runtime/viewcodeThread";
import {
  childAgentRecordsFromShells,
  resolveEffectiveAgentStatus,
  summarizeAgentTreeControl,
  type AgentTreeControlSummary,
  type ChildAgentRecord,
} from "@t3tools/client-runtime/state/child-agents";
import {
  DEFAULT_FOLDER_SORT_ORDER,
  flattenChatRows,
  resolveAgentStatusGroup,
  sortChatAgents,
  sortFolderChats,
  type AgentStatusGroup,
  type FolderSortOrder,
} from "@t3tools/client-runtime/state/thread-arrangement";
import type { AgentControlState } from "@t3tools/contracts/agentControl";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerConfig } from "@t3tools/contracts/server";
import { threadPullRequestSearchTerms } from "@t3tools/client-runtime/thread-pull-requests";

import { scopedProjectKey } from "../../lib/scopedEntities";
import type { PendingNewTask } from "../../state/use-pending-new-tasks";
import {
  buildThreadListV2ListItems,
  getThreadListOrderedSection,
  type ThreadListItem,
  type ThreadListPendingListItem,
  type ThreadListSnoozedShelfListItem,
  type ThreadListV2ThreadListItem,
  threadListV2ListItemsAreEqual,
} from "../threads/threadList";
import type { ThreadMoveAvailability } from "../threads/threadOrder";
import {
  applyPendingThreadOrder,
  reconcilePendingThreadOrder,
  type PendingThreadOrder,
} from "../threads/threadOrder";
import type { HomeProjectScope } from "./homeThreadList";
import type { HomeAgentStatus } from "../agents/agentStatus";

/**
 * Home as project folders: pinned leads on top, then one collapsible folder
 * per project holding its lead threads (the ones a user started), each with
 * its child agents behind a disclosure row, and a collapsed "Settled · N" row
 * at the bottom. Snoozed trees keep the shared shelf at the end. Lead rows
 * are the ordinary v2 rows, so swipe and long-press actions stay as they are.
 */

export type { HomeAgentStatus };

type AgentControlByThreadKey = ReadonlyMap<string, Pick<AgentControlState, "paused" | "queued">>;

/** Home's status chips. `needs-you` is an approval or a question waiting on the user. */
export type HomeStatusFilter = "all" | "working" | "needs-you";

export function matchesHomeStatusFilter(
  thread: Pick<
    EnvironmentThreadShell,
    "hasPendingApprovals" | "hasPendingUserInput" | "session" | "latestTurn"
  >,
  filter: HomeStatusFilter,
  record?: ChildAgentRecord | undefined,
): boolean {
  if (filter === "all") return true;
  return resolveHomeAgentStatus(thread, record) === filter;
}

/**
 * Whether Home lists a thread at all. Side chats belong to their parent, whichever way they
 * were started, RockBot opens from the header, and archived threads are hidden from lists.
 */
export function isHomeListedThread(thread: EnvironmentThreadShell): boolean {
  return thread.archivedAt === null && thread.kind == null && !isSideChatThread(thread);
}

/**
 * Lead trees each chip would keep, for the chip badges. `scope` is what narrows the list itself:
 * a badge that counted a side chat, RockBot or another project opened an empty list.
 */
export function countHomeStatusFilters(
  allThreads: ReadonlyArray<EnvironmentThreadShell>,
  scope?: {
    readonly environmentId: EnvironmentId | null;
    /** `scopedProjectKey`s of the selected project; null for every project. */
    readonly projectKeys: ReadonlySet<string> | null;
  },
): Record<HomeStatusFilter, number> {
  const threads =
    scope === undefined
      ? allThreads
      : allThreads.filter(
          (thread) =>
            isHomeListedThread(thread) &&
            (scope.environmentId === null || thread.environmentId === scope.environmentId) &&
            (scope.projectKeys === null ||
              scope.projectKeys.has(scopedProjectKey(thread.environmentId, thread.projectId))),
        );
  const counts = { all: 0, working: 0, "needs-you": 0 };
  const parentKey = parentKeyLookup(threads);
  const recordOf = childAgentRecordsFromShells(threads);
  const rootOf = new Map<string, string>();
  const byKey = new Map(threads.map((thread) => [threadKey(thread), thread]));
  const resolveRoot = (thread: EnvironmentThreadShell): string => {
    const key = threadKey(thread);
    const cached = rootOf.get(key);
    if (cached !== undefined) return cached;
    const seen = new Set([key]);
    let current = thread;
    for (let parent = parentKey(current); parent !== null && !seen.has(parent);) {
      const next = byKey.get(parent);
      if (next === undefined) break;
      seen.add(parent);
      current = next;
      parent = parentKey(current);
    }
    const root = threadKey(current);
    rootOf.set(key, root);
    return root;
  };
  for (const filter of ["working", "needs-you"] as const) {
    const roots = new Set<string>();
    for (const thread of threads) {
      if (matchesHomeStatusFilter(thread, filter, recordOf(thread))) {
        roots.add(resolveRoot(thread));
      }
    }
    counts[filter] = roots.size;
  }
  counts.all = threads.filter((thread) => parentKey(thread) === null).length;
  return counts;
}

/**
 * `record` is what the agent's lead says of it (`childAgentRecordsFromShells`): a provider-native
 * subagent never gets a run of its own, so its own shell reads stopped while its lead runs it.
 * The status is the one every surface shows (`resolveEffectiveAgentStatus`), so an agent that
 * finished its work reads Done here as on web, not Stopped.
 */
export function resolveHomeAgentStatus(
  thread: Pick<
    EnvironmentThreadShell,
    "hasPendingApprovals" | "hasPendingUserInput" | "session" | "latestTurn"
  > & { readonly source?: { readonly itemCount: number } | undefined },
  record?: ChildAgentRecord | undefined,
): HomeAgentStatus {
  const status = resolveEffectiveAgentStatus(
    { ...thread, itemCount: thread.source?.itemCount },
    { record },
  );
  switch (status) {
    case "approval":
    case "input":
      return "needs-you";
    case "running":
    case "queued":
      return "working";
    case "failed":
      return "failed";
    case "done":
      return "done";
    case "stopped":
      return "stopped";
    case "idle":
    case null: {
      const session = thread.session?.status;
      return session === undefined || session === "stopped" || session === "interrupted"
        ? "stopped"
        : "idle";
    }
  }
}

/**
 * The model an agent runs, named the way its server's provider lists it,
 * or a compact form of the raw id when the server does not list it.
 */
export function resolveHomeAgentModelLabel(
  serverConfigs: ReadonlyMap<EnvironmentId, Pick<ServerConfig, "providers">>,
  thread: Pick<EnvironmentThreadShell, "environmentId" | "modelSelection" | "session">,
): string | null {
  const instanceId = thread.session?.providerInstanceId ?? thread.modelSelection.instanceId;
  const slug = thread.modelSelection.model;
  const model = serverConfigs
    .get(thread.environmentId)
    ?.providers.find((provider) => provider.instanceId === instanceId)
    ?.models.find((candidate) => candidate.slug === slug);
  return model ? (model.shortName ?? model.name) : formatSubagentModelLabel(slug, null);
}

export interface HomeFolderHeaderItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-header";
  readonly key: string;
  readonly folderKey: string;
  readonly title: string;
  readonly scope: HomeProjectScope;
  /** Lead threads outside the Settled row. */
  readonly count: number;
  /** Working threads (leads and agents) outside the Settled row. */
  readonly workingCount: number;
  readonly expanded: boolean;
  /** How the folder orders its chats and agents (long-press the header to change it). */
  readonly sortOrder: FolderSortOrder;
}

export interface HomeFolderLeadItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-lead";
  readonly key: string;
  readonly entry: ThreadListV2ThreadListItem;
  /** Rows inside a folder drop the project line the folder already names. */
  readonly inFolder: boolean;
  /** The lead's agent tree (lead included) for Stop all / Resume; null without agents. */
  readonly agentTree: AgentTreeControlSummary | null;
  /** Agents a settled lead folds into its row instead of an "N agents" row; 0 otherwise. */
  readonly foldedAgentCount: number;
}

export interface HomeFolderAgentsToggleItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-agents";
  readonly key: string;
  readonly leadKey: string;
  readonly agentCount: number;
  readonly workingCount: number;
  /** Agents below the lead stopped by the user. */
  readonly pausedCount: number;
  /** Agents below the lead waiting on an approval or an answer; any opens the row. */
  readonly needsYouCount: number;
  readonly expanded: boolean;
  readonly muted: boolean;
}

export interface HomeFolderChildItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-child";
  readonly key: string;
  readonly thread: EnvironmentThreadShell;
  /** 1 for a lead's own agents, 2 for theirs, … */
  readonly depth: number;
  readonly status: HomeAgentStatus;
  /** Its session or turn is in flight, even while `status` says paused. */
  readonly running: boolean;
  /** Agent messages waiting for it. */
  readonly queued: number;
  readonly muted: boolean;
}

/** The label above one status group of a lead's agents (Status order). */
export interface HomeFolderAgentGroupItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-agent-group";
  readonly key: string;
  readonly group: AgentStatusGroup;
  readonly muted: boolean;
}

/** "Done (N)": a lead's finished agents, folded until opened. */
export interface HomeFolderAgentsDoneItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-agents-done";
  readonly key: string;
  readonly leadKey: string;
  readonly count: number;
  readonly expanded: boolean;
  readonly muted: boolean;
}

export interface HomeFolderSettledItem {
  /** Position in the folder card; null outside a folder. */
  readonly folderEdge?: HomeFolderEdge | null;
  readonly type: "folder-settled";
  readonly key: string;
  readonly folderKey: string;
  readonly count: number;
  readonly expanded: boolean;
}

/**
 * Where a row sits in its folder's card. Rows are virtualized one by one, so
 * the card is drawn by each row: `first` rounds the top, `last` the bottom.
 * Null for rows outside any folder.
 */
export interface HomeFolderEdge {
  readonly first: boolean;
  readonly last: boolean;
}

/** A draft or queued task; inside a folder it draws its slice of the card. */
export type HomeFolderPendingItem = ThreadListPendingListItem & {
  readonly folderEdge?: HomeFolderEdge | null;
};

export type HomeFolderListItem =
  | HomeFolderHeaderItem
  | HomeFolderLeadItem
  | HomeFolderAgentsToggleItem
  | HomeFolderChildItem
  | HomeFolderAgentGroupItem
  | HomeFolderAgentsDoneItem
  | HomeFolderSettledItem
  | HomeFolderPendingItem
  | ThreadListSnoozedShelfListItem;

export interface HomeFolderList {
  readonly items: HomeFolderListItem[];
  /**
   * The lead a Move up or down swaps with, by thread key: the next one the folder shows in the
   * same group. The saved order spans every folder, so "one step" in it can land on a row
   * somewhere else and look like nothing happened.
   */
  readonly moveNeighbors: ReadonlyMap<string, { readonly up?: string; readonly down?: string }>;
  readonly nextSnoozeWakeAt: string | null;
}

type Bucket = "snoozed" | "settled" | "pinned" | "active";

function threadKey(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) {
  return `${thread.environmentId}:${thread.id}`;
}

/**
 * A list's parent lookup: an agent's lead on its own computer, and for a task delegated from a
 * chat on another computer, that chat while it is in the list (web's `delegatedUnderParent`).
 * Such a task listed as a chat of its own, unrelated to the one that started it.
 */
function parentKeyLookup(threads: ReadonlyArray<EnvironmentThreadShell>) {
  let listed: Set<string> | undefined;
  return (thread: EnvironmentThreadShell): string | null => {
    if (thread.parentThreadId) return `${thread.environmentId}:${thread.parentThreadId}`;
    const from = thread.source?.delegatedFrom;
    if (from == null) return null;
    listed ??= new Set(threads.filter((row) => row.archivedAt === null).map(threadKey));
    const key = `${from.environmentId}:${from.threadId}`;
    return listed.has(key) ? key : null;
  };
}

/** The same title / PR / message-match rule as the flat list. */
function matchesHomeSearch(
  thread: EnvironmentThreadShell,
  query: string,
  matchedThreadKeys: ReadonlySet<string> | undefined,
): boolean {
  return (
    thread.title.toLocaleLowerCase().includes(query) ||
    threadPullRequestSearchTerms(thread).some((term) => term.toLocaleLowerCase().includes(query)) ||
    matchedThreadKeys?.has(
      threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
    ) === true
  );
}

function subtreeHas<T>(node: SidebarThreadTreeNode<T>, predicate: (thread: T) => boolean): boolean {
  return predicate(node.thread) || node.children.some((child) => subtreeHas(child, predicate));
}

function parseTimestampMs(isoDate: string | null | undefined): number {
  const parsed = Date.parse(isoDate ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function buildHomeFolderList(input: {
  /** Live, unarchived shells. */
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  /** Folders in display order, already narrowed to the selected project. */
  readonly scopes: ReadonlyArray<HomeProjectScope>;
  /** True while the list shows one project: threads outside it are hidden
      rather than listed loose. */
  readonly projectScoped: boolean;
  /** Already narrowed to the environment, project and search. */
  readonly pendingTasks: ReadonlyArray<PendingNewTask>;
  readonly environmentId: EnvironmentId | null;
  readonly searchQuery: string;
  /** Status chip; a match keeps its lead and agent tree, as search does. */
  readonly statusFilter?: HomeStatusFilter;
  readonly matchedThreadKeys?: ReadonlySet<string>;
  /** Same capability gates as the flat list. Absent = no gating (tests). */
  readonly settlementEnvironmentIds?: ReadonlySet<EnvironmentId>;
  readonly snoozeEnvironmentIds?: ReadonlySet<EnvironmentId>;
  readonly queuedThreadKeys?: ReadonlySet<string>;
  readonly pendingOrder?: PendingThreadOrder | null;
  readonly now: string;
  readonly collapsedFolderKeys: ReadonlySet<string>;
  readonly expandedLeadKeys: ReadonlySet<string>;
  /** Leads the user closed: they stay closed even while an agent needs the user, as on web. */
  readonly collapsedLeadKeys?: ReadonlySet<string>;
  /** Leads whose Done group is open, by thread key. */
  readonly expandedDoneLeadKeys?: ReadonlySet<string>;
  /** Folders off the default Status order, by folder key. */
  readonly folderSortOrders?: ReadonlyMap<string, FolderSortOrder>;
  readonly expandedSettledFolderKeys: ReadonlySet<string>;
  readonly snoozedShelfExpanded: boolean;
  readonly snoozeLabelNow?: string;
  readonly moveAvailability?: ReadonlyMap<string, ThreadMoveAvailability>;
  readonly shelfPreferencesLoading?: boolean;
  /** Agent control state by `${environmentId}:${threadId}`. */
  readonly agentControl?: AgentControlByThreadKey;
}): HomeFolderList {
  const { now } = input;
  // Leads' shells say which of their agents their provider sessions run now.
  const recordOf = childAgentRecordsFromShells(input.threads);
  const folderKeyByProjectKey = new Map<string, string>();
  for (const scope of input.scopes) {
    for (const ref of scope.projectRefs) {
      folderKeyByProjectKey.set(scopedProjectKey(ref.environmentId, ref.projectId), scope.key);
    }
  }

  const hasFolder = (thread: EnvironmentThreadShell) =>
    folderKeyByProjectKey.has(scopedProjectKey(thread.environmentId, thread.projectId));
  // The web sidebar's per-folder order (client-runtime thread-arrangement).
  const folderSortOf = (thread: EnvironmentThreadShell | undefined): FolderSortOrder =>
    (thread &&
      input.folderSortOrders?.get(
        folderKeyByProjectKey.get(scopedProjectKey(thread.environmentId, thread.projectId)) ?? "",
      )) ??
    DEFAULT_FOLDER_SORT_ORDER;

  let threads = input.threads.filter(
    (thread) =>
      thread.archivedAt === null &&
      (input.environmentId === null || thread.environmentId === input.environmentId) &&
      (!input.projectScoped || hasFolder(thread)),
  );
  const parentKey = parentKeyLookup(threads);
  const query = input.searchQuery.trim().toLocaleLowerCase();
  const searching = query.length > 0;
  let searchExpandKeys: ReadonlySet<string> = new Set();
  if (searching) {
    const selection = selectThreadTreeSearchMatches({
      threads,
      threadKeyOf: threadKey,
      parentKeyOf: parentKey,
      matches: (thread) => matchesHomeSearch(thread, query, input.matchedThreadKeys),
    });
    threads = threads.filter((thread) => selection.keys.has(threadKey(thread)));
    searchExpandKeys = selection.expandKeys;
  }
  const statusFilter = input.statusFilter ?? "all";
  if (statusFilter !== "all") {
    const selection = selectThreadTreeSearchMatches({
      threads,
      threadKeyOf: threadKey,
      parentKeyOf: parentKey,
      matches: (thread) => matchesHomeStatusFilter(thread, statusFilter, recordOf(thread)),
    });
    threads = threads.filter((thread) => selection.keys.has(threadKey(thread)));
    searchExpandKeys = new Set([...searchExpandKeys, ...selection.expandKeys]);
  }

  const statusByKey = new Map<string, HomeAgentStatus>();
  const statusOf = (thread: EnvironmentThreadShell): HomeAgentStatus => {
    const key = threadKey(thread);
    let status = statusByKey.get(key);
    if (status === undefined) {
      status = resolveHomeAgentStatus(thread, recordOf(thread));
      statusByKey.set(key, status);
    }
    return status;
  };
  const needsUser = (thread: EnvironmentThreadShell) => statusOf(thread) === "needs-you";
  // Working or waiting on the user: web keeps such a tree out of Settled, whoever in it is live.
  const isLive = (thread: EnvironmentThreadShell) =>
    statusOf(thread) === "working" || needsUser(thread);
  // An agent's approval or question is its lead's too: the lead cannot stay on the snoozed shelf.
  const blockedLeadKeys = new Set<string>();
  const threadByKey = new Map(threads.map((thread) => [threadKey(thread), thread]));
  for (const thread of threads) {
    if (!needsUser(thread)) continue;
    let parent = parentKey(thread);
    while (parent !== null && !blockedLeadKeys.has(parent)) {
      blockedLeadKeys.add(parent);
      const next = threadByKey.get(parent);
      parent = next === undefined ? null : parentKey(next);
    }
  }

  // Snooze outranks settlement and pinning until the thread wakes, as in the
  // flat list. A message waiting in the outbox keeps a thread active.
  let nextSnoozeWakeAt: string | null = null;
  const bucketByKey = new Map<string, Bucket>();
  for (const thread of threads) {
    const key = threadKey(thread);
    let bucket: Bucket = "active";
    if (
      (input.snoozeEnvironmentIds?.has(thread.environmentId) ?? true) &&
      effectiveSnoozed(thread, { now }) &&
      !blockedLeadKeys.has(key)
    ) {
      bucket = "snoozed";
      if (
        thread.snoozedUntil != null &&
        (nextSnoozeWakeAt === null ||
          parseTimestampMs(thread.snoozedUntil) < parseTimestampMs(nextSnoozeWakeAt))
      ) {
        nextSnoozeWakeAt = thread.snoozedUntil;
      }
    } else if (
      (input.settlementEnvironmentIds?.has(thread.environmentId) ?? true) &&
      thread.settledOverride === "settled" &&
      input.queuedThreadKeys?.has(key) !== true
    ) {
      bucket = "settled";
    } else if (thread.pinnedAt != null) {
      bucket = "pinned";
    }
    bucketByKey.set(key, bucket);
  }
  const bucketOf = (thread: EnvironmentThreadShell) => bucketByKey.get(threadKey(thread));
  // A paused agent waits for the user's Resume, so it groups with Needs you.
  const agentGroupOf = (thread: EnvironmentThreadShell): AgentStatusGroup =>
    input.agentControl?.get(threadKey(thread))?.paused === true
      ? "needs-you"
      : resolveAgentStatusGroup(thread, recordOf(thread));

  const pending =
    input.pendingOrder == null
      ? null
      : reconcilePendingThreadOrder(
          input.pendingOrder,
          getThreadListOrderedSection({
            threads: input.threads,
            section: input.pendingOrder.section,
            pendingOrder: null,
            now,
            ...(input.settlementEnvironmentIds
              ? { settlementEnvironmentIds: input.settlementEnvironmentIds }
              : {}),
            ...(input.snoozeEnvironmentIds
              ? { snoozeEnvironmentIds: input.snoozeEnvironmentIds }
              : {}),
            ...(input.queuedThreadKeys ? { queuedThreadKeys: input.queuedThreadKeys } : {}),
          }),
        );
  // Roots of one folder mix every bucket; each bucket keeps the flat list's
  // order: saved arrangement for active, newest settle first for settled.
  const sortRoots = (roots: readonly EnvironmentThreadShell[]) => {
    const order = folderSortOf(roots[0]);
    const active = roots.filter((thread) => bucketOf(thread) === "active");
    const settled = roots
      .filter((thread) => bucketOf(thread) === "settled")
      .sort(
        (left, right) =>
          parseTimestampMs(resolveSettledThreadTimestamp(right)) -
          parseTimestampMs(resolveSettledThreadTimestamp(left)),
      );
    const snoozed = roots
      .filter((thread) => bucketOf(thread) === "snoozed")
      .sort(
        (left, right) => parseTimestampMs(left.snoozedUntil) - parseTimestampMs(right.snoozedUntil),
      );
    return [
      // Status keeps the saved arrangement; Recent and Name are plain orders.
      ...(order === "status"
        ? applyPendingThreadOrder(sortActiveThreadsByOrderKey(active), "active", pending)
        : sortFolderChats(active, order)),
      ...settled,
      ...snoozed,
    ];
  };

  const tree = buildSidebarThreadTree({
    projects: input.scopes,
    threads,
    projectKeyOf: (scope) => scope.key,
    threadKeyOf: threadKey,
    parentKeyOf: parentKey,
    folderKeyOf: (thread) =>
      folderKeyByProjectKey.get(scopedProjectKey(thread.environmentId, thread.projectId)) ?? "",
    // A thread whose project this client does not know yet has no folder; it
    // lists loose on top with the pinned leads instead of disappearing.
    isPinned: (thread) => bucketOf(thread) === "pinned" || !hasFolder(thread),
    sortPinned: (roots) => [
      ...applyPendingThreadOrder(
        sortPinnedThreadsByOrderKey(roots.filter((thread) => bucketOf(thread) === "pinned")),
        "pinned",
        pending,
      ),
      ...sortRoots(roots.filter((thread) => bucketOf(thread) !== "pinned")),
    ],
    sortRoots,
    // Status: Working, Needs you, Failed, Done, newest first in each.
    sortChildren: (children) => sortChatAgents(children, folderSortOf(children[0]), agentGroupOf),
    isWorking: (thread) => resolveHomeAgentStatus(thread, recordOf(thread)) === "working",
  });

  // Lead rows are decorated by the flat list's builder so they carry the same
  // time labels, snooze clocks and move availability.
  const leadVariants: ThreadListItem[] = [];
  const addLead = (node: SidebarThreadTreeNode<EnvironmentThreadShell>, bucket: Bucket) => {
    leadVariants.push({
      thread: node.thread,
      variant: bucket === "settled" || bucket === "snoozed" ? "slim" : "card",
      snoozed: bucket === "snoozed",
      pinned: bucket === "pinned",
      isLast: false,
    });
  };
  const topNodes: SidebarThreadTreeNode<EnvironmentThreadShell>[] = [];
  const snoozedNodes: SidebarThreadTreeNode<EnvironmentThreadShell>[] = [];
  for (const node of tree.pinned) {
    (bucketOf(node.thread) === "snoozed" ? snoozedNodes : topNodes).push(node);
  }
  const folders = tree.folders.map((folder) => {
    const awake = folder.nodes.filter((node) => bucketOf(node.thread) !== "snoozed");
    for (const node of folder.nodes) {
      if (bucketOf(node.thread) === "snoozed") snoozedNodes.push(node);
    }
    const { active: open, settled } = partitionThreadTreeNodes(
      awake,
      (thread) => bucketOf(thread) === "settled",
    );
    // A settled lead with a live agent is not history yet: it lists with the open chats.
    const quietSettled = settled.filter((node) => !subtreeHas(node, isLive));
    const active = [...open, ...settled.filter((node) => subtreeHas(node, isLive))];
    // Status puts what waits on the user first, as on web; Recent and Name are plain orders.
    const byNeed =
      (input.folderSortOrders?.get(folder.key) ?? DEFAULT_FOLDER_SORT_ORDER) === "status"
        ? [
            ...active.filter((node) => subtreeHas(node, needsUser)),
            ...active.filter((node) => !subtreeHas(node, needsUser)),
          ]
        : active;
    return { folder, active: byNeed, settled: quietSettled };
  });
  snoozedNodes.sort(
    (left, right) =>
      parseTimestampMs(left.thread.snoozedUntil) - parseTimestampMs(right.thread.snoozedUntil),
  );
  const moveNeighbors = new Map<string, { up?: string; down?: string }>();
  const moveAvailability =
    input.moveAvailability === undefined ? undefined : new Map(input.moveAvailability);
  for (const { folder, active } of folders) {
    // Only Status shows the saved arrangement, with what waits on the user as its own group.
    const arranged =
      (input.folderSortOrders?.get(folder.key) ?? DEFAULT_FOLDER_SORT_ORDER) === "status";
    const movable = (node: SidebarThreadTreeNode<EnvironmentThreadShell> | undefined) =>
      arranged && node !== undefined && bucketOf(node.thread) === "active";
    active.forEach((node, index) => {
      const neighbor = (other: SidebarThreadTreeNode<EnvironmentThreadShell> | undefined) =>
        movable(node) &&
        other !== undefined &&
        movable(other) &&
        subtreeHas(other, needsUser) === subtreeHas(node, needsUser)
          ? other.key
          : undefined;
      const up = neighbor(active[index - 1]);
      const down = neighbor(active[index + 1]);
      moveNeighbors.set(node.key, {
        ...(up === undefined ? {} : { up }),
        ...(down === undefined ? {} : { down }),
      });
      const available = moveAvailability?.get(node.key);
      if (available !== undefined)
        moveAvailability?.set(node.key, {
          canMoveUp: available.canMoveUp && up !== undefined,
          canMoveDown: available.canMoveDown && down !== undefined,
        });
    });
  }
  for (const node of topNodes) addLead(node, bucketOf(node.thread) ?? "active");
  for (const { active, settled } of folders) {
    for (const node of active) addLead(node, "active");
    for (const node of settled) addLead(node, "settled");
  }
  for (const node of snoozedNodes) addLead(node, "snoozed");
  const entryByKey = new Map<string, ThreadListV2ThreadListItem>();
  for (const entry of buildThreadListV2ListItems({
    items: leadVariants,
    pendingTasks: [],
    ...(input.snoozeLabelNow !== undefined ? { snoozeLabelNow: input.snoozeLabelNow } : {}),
    ...(input.snoozeEnvironmentIds ? { snoozeEnvironmentIds: input.snoozeEnvironmentIds } : {}),
    ...(input.queuedThreadKeys ? { queuedThreadKeys: input.queuedThreadKeys } : {}),
    ...(moveAvailability ? { moveAvailability } : {}),
  })) {
    if (entry.type === "v2-thread") entryByKey.set(threadKey(entry.item.thread), entry);
  }

  const agentControl: AgentControlByThreadKey = input.agentControl ?? new Map();
  const revealing = searching || statusFilter !== "all";
  const items: HomeFolderListItem[] = [];
  const pushTree = (
    node: SidebarThreadTreeNode<EnvironmentThreadShell>,
    inFolder: boolean,
    muted: boolean,
    settled = false,
  ) => {
    const entry = entryByKey.get(node.key);
    if (entry === undefined) return;
    if (node.children.length === 0) {
      items.push({
        type: "folder-lead",
        key: entry.key,
        entry,
        inFolder,
        agentTree: null,
        foldedAgentCount: 0,
      });
      return;
    }
    const tree = flattenSidebarThreadNode(node, () => true).map((row) => ({
      key: row.node.key,
      thread: row.node.thread,
      depth: row.depth,
      running: resolveHomeAgentStatus(row.node.thread, recordOf(row.node.thread)) === "working",
    }));
    const agentTree = summarizeAgentTreeControl(tree, agentControl);
    const agents = tree.slice(1);
    // A settled tree whose agents are all quiet folds them into the lead row;
    // the thread screen still lists them. A working, waiting, failed or paused
    // agent keeps the disclosure, and so does a search that matched one.
    const quiet = agents.every((row) => {
      const status = resolveHomeAgentStatus(row.thread, recordOf(row.thread));
      return (
        (status === "idle" || status === "stopped" || status === "done") &&
        !agentControl.get(row.key)?.paused
      );
    });
    if (settled && quiet && !searchExpandKeys.has(node.key)) {
      items.push({
        type: "folder-lead",
        key: entry.key,
        entry,
        inFolder,
        agentTree,
        foldedAgentCount: node.descendantCount,
      });
      return;
    }
    items.push({
      type: "folder-lead",
      key: entry.key,
      entry,
      inFolder,
      agentTree,
      foldedAgentCount: 0,
    });
    const needsYouCount = agents.filter((row) => needsUser(row.thread)).length;
    // An agent waiting on the user opens its lead by itself, as on web; the user's own close
    // wins over that, so a tap always does what the row shows.
    const expanded =
      searchExpandKeys.has(node.key) ||
      input.expandedLeadKeys.has(node.key) ||
      (needsYouCount > 0 && input.collapsedLeadKeys?.has(node.key) !== true);
    items.push({
      type: "folder-agents",
      key: `folder-agents:${node.key}`,
      leadKey: node.key,
      agentCount: node.descendantCount,
      workingCount: node.workingDescendantCount,
      pausedCount: agents.filter((row) => agentControl.get(row.key)?.paused === true).length,
      needsYouCount,
      expanded,
      muted,
    });
    if (!expanded) return;
    // An open lead shows its whole tree; nested agents indent by depth. Under
    // Status its own agents fall into groups and Done folds, as on web.
    const rows = flattenChatRows(node, {
      isExpanded: () => true,
      groupOf: folderSortOf(node.thread) === "status" ? agentGroupOf : null,
      isDoneExpanded: (leadKey) =>
        searching || statusFilter !== "all" || input.expandedDoneLeadKeys?.has(leadKey) === true,
    });
    for (const row of rows.slice(1)) {
      if (row.kind === "group") {
        items.push({
          type: "folder-agent-group",
          key: `folder-agent-group:${row.key}`,
          group: row.group,
          muted,
        });
        continue;
      }
      if (row.kind === "done") {
        items.push({
          type: "folder-agents-done",
          key: `folder-agents-done:${row.leadKey}`,
          leadKey: row.leadKey,
          count: row.count,
          expanded: row.expanded,
          muted,
        });
        continue;
      }
      const control = agentControl.get(row.key);
      const thread = row.row.node.thread;
      items.push({
        type: "folder-child",
        key: `folder-child:${row.key}`,
        thread,
        depth: row.row.depth,
        status: control?.paused ? "paused" : resolveHomeAgentStatus(thread, recordOf(thread)),
        running: resolveHomeAgentStatus(thread, recordOf(thread)) === "working",
        queued: control?.queued ?? 0,
        muted,
      });
    }
  };

  for (const node of topNodes) pushTree(node, false, bucketOf(node.thread) === "settled");

  const pendingByFolderKey = new Map<string, PendingNewTask[]>();
  const looseTasks: PendingNewTask[] = [];
  for (const task of input.pendingTasks) {
    const folderKey = folderKeyByProjectKey.get(
      scopedProjectKey(task.environmentId, task.projectId),
    );
    if (folderKey === undefined) {
      looseTasks.push(task);
      continue;
    }
    const list = pendingByFolderKey.get(folderKey);
    if (list) list.push(task);
    else pendingByFolderKey.set(folderKey, [task]);
  }
  const pushPending = (tasks: readonly PendingNewTask[]) =>
    tasks.forEach((pendingTask, index) =>
      items.push({
        type: "v2-pending",
        key: `v2-${pendingTask.key}`,
        pendingTask,
        showPendingDivider: index === 0,
        showTrailingDivider: false,
      }),
    );
  pushPending(looseTasks);

  for (const { folder, active, settled } of folders) {
    const folderTasks = pendingByFolderKey.get(folder.key) ?? [];
    if (active.length === 0 && settled.length === 0 && folderTasks.length === 0) continue;
    // A search or a status chip only leaves matches behind, so nothing may hide them.
    const expanded = revealing || !input.collapsedFolderKeys.has(folder.key);
    let workingCount = 0;
    for (const node of active) {
      workingCount +=
        node.workingDescendantCount +
        (resolveHomeAgentStatus(node.thread, recordOf(node.thread)) === "working" ? 1 : 0);
    }
    items.push({
      type: "folder-header",
      key: `folder:${folder.key}`,
      folderKey: folder.key,
      title: folder.project.title,
      scope: folder.project,
      count: active.length,
      workingCount,
      expanded,
      sortOrder: input.folderSortOrders?.get(folder.key) ?? DEFAULT_FOLDER_SORT_ORDER,
    });
    if (!expanded) continue;
    for (const node of active) pushTree(node, true, false);
    pushPending(folderTasks);
    if (settled.length === 0) continue;
    const settledExpanded = revealing || input.expandedSettledFolderKeys.has(folder.key);
    items.push({
      type: "folder-settled",
      key: `folder-settled:${folder.key}`,
      folderKey: folder.key,
      count: settled.length,
      expanded: settledExpanded,
    });
    if (settledExpanded) for (const node of settled) pushTree(node, true, true, true);
  }

  if (snoozedNodes.length > 0) {
    // A status chip's match may be a snoozed chat still at work: the shelf must not hide it.
    const snoozedExpanded = input.snoozedShelfExpanded || statusFilter !== "all";
    items.push({
      type: "v2-snoozed-shelf",
      key: "v2-snoozed-shelf",
      count: snoozedNodes.length,
      expanded: snoozedExpanded,
      disabled: input.shelfPreferencesLoading === true,
    });
    if (snoozedExpanded) for (const node of snoozedNodes) pushTree(node, false, true);
  }

  // A folder card runs from its header to the row before the next header or
  // the snoozed shelf; each row carries its edge so it can draw its part.
  const folderEdgeAt = new Map<number, HomeFolderEdge>();
  for (let start = 0; start < items.length; start++) {
    if (items[start]?.type !== "folder-header") continue;
    let end = start + 1;
    while (
      end < items.length &&
      items[end]?.type !== "folder-header" &&
      items[end]?.type !== "v2-snoozed-shelf"
    ) {
      end++;
    }
    for (let index = start; index < end; index++) {
      folderEdgeAt.set(index, { first: index === start, last: index === end - 1 });
    }
    start = end - 1;
  }

  // Hairlines separate consecutive lead rows only; a lead's agents and every
  // header draw their own structure.
  return {
    items: items.map((rawItem, index) => {
      const folderEdge = folderEdgeAt.get(index) ?? null;
      const item =
        rawItem.type === "v2-snoozed-shelf" || folderEdge === null
          ? rawItem
          : { ...rawItem, folderEdge };
      if (item.type !== "folder-lead" && item.type !== "v2-pending") return item;
      const next = items[index + 1];
      const showTrailingDivider =
        next?.type === "folder-lead" || (next?.type === "v2-pending" && !next.showPendingDivider);
      if (item.type === "v2-pending") {
        return showTrailingDivider === item.showTrailingDivider
          ? item
          : { ...item, showTrailingDivider };
      }
      return showTrailingDivider === item.entry.showTrailingDivider
        ? item
        : { ...item, entry: { ...item.entry, showTrailingDivider } };
    }),
    moveNeighbors,
    nextSnoozeWakeAt,
  };
}

/** Recycled-list equality: rows re-render only when what they draw moved. */
function folderEdgesAreEqual(
  previous: HomeFolderEdge | null | undefined,
  next: HomeFolderEdge | null | undefined,
): boolean {
  return previous?.first === next?.first && previous?.last === next?.last;
}

export function homeFolderListItemsAreEqual(
  previous: HomeFolderListItem,
  item: HomeFolderListItem,
): boolean {
  if (
    item.type !== "v2-snoozed-shelf" &&
    previous.type !== "v2-snoozed-shelf" &&
    !folderEdgesAreEqual(previous.folderEdge, item.folderEdge)
  ) {
    return false;
  }
  switch (item.type) {
    case "folder-header":
      return (
        previous.type === "folder-header" &&
        previous.key === item.key &&
        previous.title === item.title &&
        previous.scope.representative === item.scope.representative &&
        previous.count === item.count &&
        previous.workingCount === item.workingCount &&
        previous.expanded === item.expanded &&
        previous.sortOrder === item.sortOrder
      );
    case "folder-lead":
      return (
        previous.type === "folder-lead" &&
        previous.inFolder === item.inFolder &&
        previous.foldedAgentCount === item.foldedAgentCount &&
        agentTreesAreEqual(previous.agentTree, item.agentTree) &&
        threadListV2ListItemsAreEqual(previous.entry, item.entry)
      );
    case "folder-agents":
      return (
        previous.type === "folder-agents" &&
        previous.key === item.key &&
        previous.agentCount === item.agentCount &&
        previous.workingCount === item.workingCount &&
        previous.pausedCount === item.pausedCount &&
        previous.needsYouCount === item.needsYouCount &&
        previous.expanded === item.expanded &&
        previous.muted === item.muted
      );
    case "folder-child":
      return (
        previous.type === "folder-child" &&
        previous.key === item.key &&
        previous.thread === item.thread &&
        previous.depth === item.depth &&
        previous.status === item.status &&
        previous.running === item.running &&
        previous.queued === item.queued &&
        previous.muted === item.muted
      );
    case "folder-agent-group":
      return (
        previous.type === "folder-agent-group" &&
        previous.key === item.key &&
        previous.muted === item.muted
      );
    case "folder-agents-done":
      return (
        previous.type === "folder-agents-done" &&
        previous.key === item.key &&
        previous.count === item.count &&
        previous.expanded === item.expanded &&
        previous.muted === item.muted
      );
    case "folder-settled":
      return (
        previous.type === "folder-settled" &&
        previous.key === item.key &&
        previous.count === item.count &&
        previous.expanded === item.expanded
      );
    case "v2-pending":
    case "v2-snoozed-shelf":
      return (
        (previous.type === "v2-pending" || previous.type === "v2-snoozed-shelf") &&
        threadListV2ListItemsAreEqual(previous, item)
      );
  }
}

function agentTreesAreEqual(
  previous: AgentTreeControlSummary | null,
  next: AgentTreeControlSummary | null,
): boolean {
  if (previous === null || next === null) return previous === next;
  return (
    previous.running === next.running &&
    previous.paused === next.paused &&
    previous.queued === next.queued
  );
}

export interface LeadExpansion {
  readonly expanded: ReadonlySet<string>;
  readonly collapsed: ReadonlySet<string>;
}

/**
 * A tap on a lead's agents row, given what the row shows. Web keeps the same override per lead
 * (Sidebar's `threadExpansionOverrides`): the tap flips what is on screen, whatever opened it.
 */
export function toggleLeadExpansion(
  state: LeadExpansion,
  leadKey: string,
  shownExpanded: boolean,
): LeadExpansion {
  const expanded = new Set(state.expanded);
  const collapsed = new Set(state.collapsed);
  (shownExpanded ? expanded : collapsed).delete(leadKey);
  (shownExpanded ? collapsed : expanded).add(leadKey);
  return { expanded, collapsed };
}
