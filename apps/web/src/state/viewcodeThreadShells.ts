import type { EnvironmentThreadShell as NativeThreadShell } from "@t3tools/client-runtime/state/models";
import { movedThreadCopyKeys, quietThreadShellList } from "@t3tools/client-runtime/state/threads";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { scopeThreadShell } from "@t3tools/client-runtime/viewcodeThread";
import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import {
  readThreadShell as readNativeThreadShell,
  useThreadShell as useNativeThreadShell,
  useThreadShells as useNativeThreadShells,
} from "./entities";
import { environmentThreadShells } from "./threads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

type LegacyShell = ReturnType<typeof scopeThreadShell>;
export type ViewCodeSidebarThread = NativeThreadShell &
  Pick<
    LegacyShell,
    "session" | "latestTurn" | "kind" | "parentThreadId" | "debugMode" | "backgroundLiveness"
  >;

// Native shells are replaced, never mutated, so one presented copy per shell object is
// always current. Unchanged threads keep their identity, which memoised rows compare.
const presented = new WeakMap<NativeThreadShell, ViewCodeSidebarThread>();
const presentedLists = new WeakMap<
  ReadonlyArray<NativeThreadShell>,
  ReadonlyArray<ViewCodeSidebarThread>
>();

function present(thread: NativeThreadShell): ViewCodeSidebarThread {
  const cached = presented.get(thread);
  if (cached !== undefined) return cached;
  const next = presentUncached(thread);
  presented.set(thread, next);
  return next;
}

/** Exported for tests. */
export function presentViewCodeThreadShells(
  threads: ReadonlyArray<NativeThreadShell>,
): ReadonlyArray<ViewCodeSidebarThread> {
  const cached = presentedLists.get(threads);
  if (cached !== undefined) return cached;
  const next = threads.map(present);
  presentedLists.set(threads, next);
  return next;
}

function presentUncached(thread: NativeThreadShell): ViewCodeSidebarThread {
  const { session, latestTurn, kind, parentThreadId, debugMode, backgroundLiveness } =
    scopeThreadShell(thread.environmentId, thread.source);
  return {
    ...thread,
    session,
    latestTurn,
    ...(kind === undefined ? {} : { kind }),
    ...(parentThreadId === undefined ? {} : { parentThreadId }),
    ...(debugMode === undefined ? {} : { debugMode }),
    ...(backgroundLiveness === undefined ? {} : { backgroundLiveness }),
  };
}

export function useViewCodeThreadShells(enabled = true): ReadonlyArray<ViewCodeSidebarThread> {
  const threads = useNativeThreadShells(enabled);
  return presentViewCodeThreadShells(threads);
}

// Every shell, hidden ones included like `useThreadShells`, held through a running thread's
// timestamp, item-count and latest-message ticks and through recorded opens. Only for readers
// that use none of those fields: status, needs, kind, archive state and the like still update.
const quietAllThreadShellsAtom = quietThreadShellList(environmentThreadShells.threadShellsAtom);
const NO_THREAD_SHELLS_ATOM = Atom.make<ReadonlyArray<NativeThreadShell>>([]);

/**
 * Drops the copy a moved chat left behind where this client also lists the chat it continues
 * as: they are one conversation. Upstream's navigation list does the same over unarchived
 * threads; ViewCode's lists keep archived ones and child agents, so they filter here.
 */
export function dropMovedThreadCopies<T extends NativeThreadShell>(
  threads: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const copies = movedThreadCopyKeys(threads.filter((thread) => thread.archivedAt === null));
  if (copies.size === 0) return threads;
  return threads.filter(
    (thread) =>
      thread.archivedAt !== null ||
      !copies.has(threadKey({ environmentId: thread.environmentId, threadId: thread.id })),
  );
}

// What lists show: without threads a hidden tag hides (`visibleThreadShellsAtom`) and without
// moved-away copies. Point reads and the complete atoms above still find every thread.
const listedThreadShellsAtom = Atom.map(
  environmentThreadShells.visibleThreadShellsAtom,
  dropMovedThreadCopies,
);
const quietListedThreadShellsAtom = quietThreadShellList(listedThreadShellsAtom);
const quietListedViewCodeThreadShellsAtom = Atom.map(
  quietListedThreadShellsAtom,
  presentViewCodeThreadShells,
);
const liveListedViewCodeThreadShellsAtom = Atom.map(
  listedThreadShellsAtom,
  presentViewCodeThreadShells,
);

/** The quiet list and the live one as ViewCode shells, for `useAtomValue(list, select)`. */
export const quietViewCodeThreadShellsAtom = Atom.map(
  quietAllThreadShellsAtom,
  presentViewCodeThreadShells,
);
export const liveViewCodeThreadShellsAtom = Atom.map(
  environmentThreadShells.threadShellsAtom,
  presentViewCodeThreadShells,
);

/** The sidebar's list: quiet, or live while it searches (search ranks by recorded opens). */
export function useSidebarViewCodeThreadShells(
  live: boolean,
): ReadonlyArray<ViewCodeSidebarThread> {
  return useAtomValue(
    live ? liveListedViewCodeThreadShellsAtom : quietListedViewCodeThreadShellsAtom,
  );
}

/** The listed threads, quiet, for counts: the rail must not count a chat the sidebar hides. */
export function useQuietListedThreadShells(): ReadonlyArray<NativeThreadShell> {
  return useAtomValue(quietListedThreadShellsAtom);
}

/** The listed threads as ViewCode shells, quiet: what may keep a tab in the tab strip. */
export function useQuietListedViewCodeThreadShells(): ReadonlyArray<ViewCodeSidebarThread> {
  return useAtomValue(quietListedViewCodeThreadShellsAtom);
}

export function useQuietAllThreadShells(enabled = true): ReadonlyArray<NativeThreadShell> {
  return useAtomValue(enabled ? quietAllThreadShellsAtom : NO_THREAD_SHELLS_ATOM);
}

export function readViewCodeThreadShell(ref: ScopedThreadRef): ViewCodeSidebarThread | null {
  const thread = readNativeThreadShell(ref);
  return thread === null ? null : present(thread);
}

export function useViewCodeThreadShell(ref: ScopedThreadRef | null): ViewCodeSidebarThread | null {
  const thread = useNativeThreadShell(ref);
  return (() => (thread === null ? null : present(thread)))();
}
