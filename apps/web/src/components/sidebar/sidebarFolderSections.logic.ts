/**
 * Splits one project folder of the sidebar tree into the "Needs you" group at
 * its top, its active threads, and the collapsed "Settled" group at its
 * bottom, and narrows a folder to a search query. Generic over the thread record like sidebarThreadTree, so
 * tests can use plain objects.
 *
 * A lead and its child agents always travel together: the lead's settled
 * state decides where the whole tree goes, and any live thread in the tree
 * (working, or blocked on the user) keeps it active so work never hides in
 * the Settled group. A tree with any thread waiting on the user goes to Needs
 * you instead, and returns to its place once nothing in it waits.
 *
 * Pinned trees are not folder nodes, so they stay in the pinned list above
 * the folders: that is already the top, and moving them would make the pin
 * order jump whenever an agent asks something.
 */
import type { SidebarThreadTreeNode } from "./sidebarThreadTree";

export interface SidebarFolderSections<T> {
  /** Trees waiting on the user, in their active order. */
  readonly needsYou: readonly SidebarThreadTreeNode<T>[];
  readonly active: readonly SidebarThreadTreeNode<T>[];
  /** Newest settlement first. */
  readonly settled: readonly SidebarThreadTreeNode<T>[];
}

/**
 * The settled rule upstream's sidebar used: the server's settledOverride
 * (manual settle or auto-settle), honored only where the environment supports
 * settlement so a thread can never land somewhere it cannot be un-settled.
 */
export function isSidebarThreadSettled(
  thread: { readonly settledOverride?: "settled" | "active" | null | undefined },
  supportsSettlement: boolean,
): boolean {
  return supportsSettlement && thread.settledOverride === "settled";
}

/**
 * Pinned threads sit above the folders, except a settled one: as upstream,
 * settling beats pinning (the server clears the pin on settle, and a thread
 * auto-settled while pinned must not stay on top).
 */
export function isSidebarThreadPinnedOnTop(
  thread: { readonly pinnedAt?: string | null | undefined },
  isSettled: boolean,
): boolean {
  return thread.pinnedAt != null && !isSettled;
}

function subtreeHas<T>(node: SidebarThreadTreeNode<T>, predicate: (thread: T) => boolean): boolean {
  if (predicate(node.thread)) return true;
  return node.children.some((child) => subtreeHas(child, predicate));
}

export function partitionSidebarFolderNodes<T>(
  nodes: readonly SidebarThreadTreeNode<T>[],
  input: {
    readonly isSettled: (thread: T) => boolean;
    /** Working or waiting on the user: such a tree stays active. */
    readonly isLive: (thread: T) => boolean;
    /** Waiting on the user (approval or input): such a tree goes to Needs you. */
    readonly needsUser: (thread: T) => boolean;
    /** Sort key for the Settled group; larger is newer. */
    readonly settledAtMs: (thread: T) => number;
  },
): SidebarFolderSections<T> {
  const needsYou: SidebarThreadTreeNode<T>[] = [];
  const active: SidebarThreadTreeNode<T>[] = [];
  const settled: SidebarThreadTreeNode<T>[] = [];
  for (const node of nodes) {
    if (subtreeHas(node, input.needsUser)) needsYou.push(node);
    else if (input.isSettled(node.thread) && !subtreeHas(node, input.isLive)) settled.push(node);
    else active.push(node);
  }
  return {
    needsYou,
    active,
    settled: settled.toSorted(
      (left, right) =>
        input.settledAtMs(right.thread) - input.settledAtMs(left.thread) ||
        left.key.localeCompare(right.key),
    ),
  };
}

/** Every thread in the given trees, parents before their children. */
export function collectSidebarTreeThreads<T>(nodes: readonly SidebarThreadTreeNode<T>[]): T[] {
  const threads: T[] = [];
  const visit = (node: SidebarThreadTreeNode<T>) => {
    threads.push(node.thread);
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return threads;
}

// Adapted from J3 Code (MIT): "Archive all" on a folder's Settled group.
/**
 * What "Archive all" archives: each settled tree as one unit, agents before their lead. A
 * tree with a thread this client may not change is left out whole. Where a thread's server
 * cascades (`threadArchiveCascadesAgents`), its agents on that computer are left to it, so one
 * restore brings them back; a thread on another computer than its parent is always sent.
 */
export function settledArchiveTrees<T>(
  settled: readonly SidebarThreadTreeNode<T>[],
  canArchive: (thread: T) => boolean,
  cascades: (thread: T) => boolean = () => false,
  environmentOf: (thread: T) => unknown = () => undefined,
): T[][] {
  const trees: T[][] = [];
  for (const node of settled) {
    let archivable = true;
    const threads: T[] = [];
    // `covered`: an ancestor on the same computer takes this thread with it.
    const visit = (current: SidebarThreadTreeNode<T>, covered: boolean) => {
      archivable &&= canArchive(current.thread);
      const takesOwn = covered || cascades(current.thread);
      for (const child of current.children) {
        visit(child, takesOwn && environmentOf(child.thread) === environmentOf(current.thread));
      }
      if (!covered) threads.push(current.thread);
    };
    visit(node, false);
    if (archivable) trees.push(threads);
  }
  return trees;
}

/**
 * Whether archiving a thread alone takes agents with it, for the question asked first. Its
 * server must cascade, and it takes only agents on its own computer that are not at work: a
 * working agent stays listed, and one on another computer is not the server's to archive.
 */
export function archiveTakesAgents<T>(input: {
  readonly key: string;
  readonly cascades: boolean;
  readonly parentKeyByKey: ReadonlyMap<string, string>;
  readonly threadOf: (key: string) => T | undefined;
  readonly isTaken: (agent: T) => boolean;
}): boolean {
  if (!input.cascades) return false;
  for (const [childKey, parentKey] of input.parentKeyByKey) {
    if (parentKey !== input.key) continue;
    const child = input.threadOf(childKey);
    if (child !== undefined && input.isTaken(child)) return true;
  }
  return false;
}

/**
 * Archives the trees one thread at a time and returns how many trees failed. A
 * failure stops that tree only, which keeps its lead with the agents still listed.
 */
export async function archiveSettledTrees<T>(
  trees: readonly (readonly T[])[],
  archive: (thread: T) => Promise<boolean>,
): Promise<number> {
  let failures = 0;
  for (const tree of trees) {
    for (const thread of tree) {
      const archived = await archive(thread).catch(() => false);
      if (archived) continue;
      failures += 1;
      break;
    }
  }
  return failures;
}

/**
 * A matching thread keeps its whole subtree; a non-matching one stays only as
 * the path to matching child agents, so a hit is never shown without its lead.
 */
function pruneNode<T>(
  node: SidebarThreadTreeNode<T>,
  matches: (key: string) => boolean,
  isWorking: (thread: T) => boolean,
): SidebarThreadTreeNode<T> | null {
  if (matches(node.key)) return node;
  const children = node.children.flatMap((child) => pruneNode(child, matches, isWorking) ?? []);
  if (children.length === 0) return null;
  let descendantCount = children.length;
  let workingDescendantCount = 0;
  for (const child of children) {
    descendantCount += child.descendantCount;
    workingDescendantCount += child.workingDescendantCount + (isWorking(child.thread) ? 1 : 0);
  }
  return { ...node, children, descendantCount, workingDescendantCount };
}

export interface SidebarFolderSearchResult<T> extends SidebarFolderSections<T> {
  /** A match lives in the Settled group, so the group must open to show it. */
  readonly settledHasMatch: boolean;
}

/** Narrows every group to trees containing a matched thread key. */
export function filterSidebarFolderSections<T>(
  sections: SidebarFolderSections<T>,
  input: {
    readonly matches: (key: string) => boolean;
    /** Same predicate the tree used for its working counts. */
    readonly isWorking: (thread: T) => boolean;
  },
): SidebarFolderSearchResult<T> {
  const prune = (node: SidebarThreadTreeNode<T>) =>
    pruneNode(node, input.matches, input.isWorking) ?? [];
  const settled = sections.settled.flatMap(prune);
  return {
    needsYou: sections.needsYou.flatMap(prune),
    active: sections.active.flatMap(prune),
    settled,
    settledHasMatch: settled.length > 0,
  };
}

/**
 * The Settled group's open state is a per-folder preference stored alongside
 * folder expansion; this prefix keeps its keys apart from project keys.
 */
export function settledGroupPreferenceKey(folderKey: string): string {
  return `settled-group:${folderKey}`;
}
