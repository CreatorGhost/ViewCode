import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  type ChildAgentEntry,
  collectChildAgents,
} from "@t3tools/client-runtime/state/child-agents";
import { resolveActiveSidechat, sidechatsOf } from "@t3tools/client-runtime/state/sidechat";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useAtomValue } from "@effect/atom-react";
import type * as Atom from "effect/reactivity/Atom";

import { agentStopState } from "../components/agents/agentStop.logic";
import {
  liveViewCodeThreadShellsAtom,
  quietViewCodeThreadShellsAtom,
  type ViewCodeSidebarThread,
} from "./viewcodeThreadShells";

/**
 * A selection over the whole shell list that returns its last value while `same` holds, so
 * `useAtomValue(list, select)` re-renders a reader for its own threads only. Selections over
 * the quiet list read no timestamp, item count or latest message.
 */
export function heldSelector<Source, Value>(
  select: (source: Source) => Value,
  same: (held: Value, next: Value) => boolean,
): (source: Source) => Value {
  let held: { readonly value: Value } | undefined;
  return (source) => {
    const next = select(source);
    if (held !== undefined && same(held.value, next)) return held.value;
    held = { value: next };
    return next;
  };
}

type Shells = ReadonlyArray<ViewCodeSidebarThread>;
/** The hooks below read the app's list; a test passes its own. */
type ShellList = Atom.Atom<Shells>;
export type ChildAgents = ReadonlyArray<ChildAgentEntry<ViewCodeSidebarThread>>;

const NO_AGENTS: ChildAgents = [];

// A shell object is replaced whenever any field its thread shows changes, so the same object is
// the same agent; `running` and the lead's record come from other shells.
function sameChildAgents(held: ChildAgents, next: ChildAgents): boolean {
  return (
    held.length === next.length &&
    held.every((entry, index) => {
      const other = next[index];
      return (
        other !== undefined &&
        entry.thread === other.thread &&
        entry.depth === other.depth &&
        entry.running === other.running &&
        entry.record?.status === other.record?.status
      );
    })
  );
}

export function childAgentsSelector(environmentId: EnvironmentId, threadId: ThreadId | null) {
  return heldSelector(
    (threads: Shells): ChildAgents =>
      threadId === null ? NO_AGENTS : collectChildAgents(threads, { environmentId, threadId }),
    sameChildAgents,
  );
}

/** `collectChildAgents` for one lead; none for a null thread. */
export function useChildAgents(
  environmentId: EnvironmentId,
  threadId: ThreadId | null,
  list: ShellList = quietViewCodeThreadShellsAtom,
) {
  // The compiler keeps one selector, and so its held value, per lead.
  const select = childAgentsSelector(environmentId, threadId);
  return useAtomValue(list, select);
}

export type RunningAgent = { readonly id: ThreadId; readonly title: string };

export function otherRunningAgentsSelector(ref: ScopedThreadRef | null) {
  return heldSelector(
    (threads: Shells): ReadonlyArray<RunningAgent> =>
      agentStopState(threads, ref, null).othersRunning.map((entry) => ({
        id: entry.thread.id,
        title: entry.thread.title,
      })),
    (held, next) =>
      held.length === next.length &&
      held.every(
        (agent, index) => agent.id === next[index]?.id && agent.title === next[index]?.title,
      ),
  );
}

/** The other running agents of `ref`'s agent tree, for the composer's Stop choice. */
export function useOtherRunningAgents(
  ref: ScopedThreadRef | null,
  list: ShellList = quietViewCodeThreadShellsAtom,
) {
  const environmentId = ref?.environmentId ?? null;
  const threadId = ref?.threadId ?? null;
  const select = otherRunningAgentsSelector(
    environmentId === null || threadId === null ? null : { environmentId, threadId },
  );
  return useAtomValue(list, select);
}

export type ActiveSidechat = { readonly id: ThreadId; readonly title: string } | null;

export function activeSidechatSelector(
  environmentId: EnvironmentId,
  parentThreadId: ThreadId,
  preferred: Parameters<typeof resolveActiveSidechat>[1],
) {
  return heldSelector(
    (threads: Shells): ActiveSidechat => {
      const active = resolveActiveSidechat(
        sidechatsOf(
          threads.filter((thread) => thread.environmentId === environmentId),
          parentThreadId,
        ),
        preferred,
      );
      return active === null ? null : { id: active.id, title: active.title };
    },
    (held, next) => held?.id === next?.id && held?.title === next?.title,
  );
}

/** The side chat a parent's dock shows. Reads the live list: the newest side chat is the default. */
export function useActiveSidechat(
  environmentId: EnvironmentId,
  parentThreadId: ThreadId,
  preferred: Parameters<typeof resolveActiveSidechat>[1],
  list: ShellList = liveViewCodeThreadShellsAtom,
) {
  const select = activeSidechatSelector(environmentId, parentThreadId, preferred);
  return useAtomValue(list, select);
}

export interface ThreadTabShells {
  /** The shells of the listed tabs that are loaded, by scoped thread key. */
  readonly byKey: ReadonlyMap<string, ViewCodeSidebarThread>;
  /** The title of a child agent's lead, for the tabs that have one. */
  readonly leadTitleByKey: ReadonlyMap<string, string>;
}

function sameMap<Value>(held: ReadonlyMap<string, Value>, next: ReadonlyMap<string, Value>) {
  if (held.size !== next.size) return false;
  for (const [key, value] of held) if (next.get(key) !== value) return false;
  return true;
}

export function threadTabShellsSelector(
  tabs: ReadonlyArray<string> | undefined,
  activeKey: string | null,
) {
  const wanted = new Set(tabs);
  if (activeKey !== null) wanted.add(activeKey);
  return heldSelector(
    (threads: Shells): ThreadTabShells => {
      const all = new Map(
        threads.map((thread) => [
          scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id }),
          thread,
        ]),
      );
      const byKey = new Map<string, ViewCodeSidebarThread>();
      const leadTitleByKey = new Map<string, string>();
      for (const key of wanted) {
        const thread = all.get(key);
        if (thread === undefined) continue;
        byKey.set(key, thread);
        if (!thread.parentThreadId) continue;
        // A child agent's lead lives in the same environment, so it is found by the same key.
        const lead = all.get(
          scopedThreadKey({
            environmentId: thread.environmentId,
            threadId: thread.parentThreadId,
          }),
        );
        if (lead !== undefined) leadTitleByKey.set(key, lead.title);
      }
      return { byKey, leadTitleByKey };
    },
    (held, next) =>
      sameMap(held.byKey, next.byKey) && sameMap(held.leadTitleByKey, next.leadTitleByKey),
  );
}

/** What the tab strip shows of an environment's open tabs and the active thread. */
export function useThreadTabShells(
  tabs: ReadonlyArray<string> | undefined,
  activeKey: string | null,
  list: ShellList = quietViewCodeThreadShellsAtom,
) {
  const select = threadTabShellsSelector(tabs, activeKey);
  return useAtomValue(list, select);
}
