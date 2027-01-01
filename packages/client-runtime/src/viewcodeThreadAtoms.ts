import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";

import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { threadOwnNeed } from "@t3tools/shared/threadNeedsYou";

import { parseThreadKey, threadKey } from "./state/entities.ts";
import type { EnvironmentThreadShell as NativeThreadShell } from "./state/models.ts";
import { isThreadWorking } from "./state/threadInbox.ts";
import { hiddenThreadKeys, visibilityParentKey } from "./state/threadTagFilter.ts";
import { createEnvironmentThreadDetailAtoms } from "./state/threadDetail.ts";
import { createEnvironmentThreadShellAtoms, movedThreadCopyKeys } from "./state/threadShell.ts";
import { type EnvironmentThreadState as NativeThreadState } from "./state/threadState.ts";
import {
  scopeThreadShell,
  viewCodeThread,
  type EnvironmentThread,
  type EnvironmentThreadShell,
  type OrchestrationMessage,
  type ViewCodeThread,
} from "./viewcodeThread.ts";

export interface EnvironmentThreadState extends Omit<NativeThreadState, "data"> {
  readonly data: Option.Option<ViewCodeThread>;
  readonly page: Option.Option<{
    readonly beforeCursor: string | null;
    readonly hasMore: boolean;
    readonly loadingOlder: boolean;
  }>;
  readonly stalled?: true;
}

const presentedThreads = new WeakMap<OrchestrationV2ThreadProjection, ViewCodeThread>();

/** One conversion per projection, shared by the thread atom and the state atom. */
function presentThread(projection: OrchestrationV2ThreadProjection): ViewCodeThread {
  let thread = presentedThreads.get(projection);
  if (thread === undefined) {
    thread = viewCodeThread(projection);
    presentedThreads.set(projection, thread);
  }
  return thread;
}

const presentedStates = new WeakMap<NativeThreadState, EnvironmentThreadState>();

export function viewCodeThreadState(state: NativeThreadState): EnvironmentThreadState {
  const cached = presentedStates.get(state);
  if (cached !== undefined) return cached;
  const result: EnvironmentThreadState = {
    ...state,
    data: Option.map(state.data, presentThread),
    page: Option.some({
      beforeCursor: state.history.historyCursor,
      hasMore: state.history.hasMoreHistory,
      loadingOlder: state.history.loading,
    }),
  };
  presentedStates.set(state, result);
  return result;
}

export function threadHasOlderTurns(state: EnvironmentThreadState): boolean {
  return state.history.hasMoreHistory;
}

export function createViewCodeThreadDetailAtoms<E>(
  input: Parameters<typeof createEnvironmentThreadDetailAtoms<E>>[0],
) {
  const native = createEnvironmentThreadDetailAtoms(input);
  const threads = Atom.family((key: string) => {
    const ref = parseThreadKey(key);
    let previous: ReturnType<typeof native.threadAtom> extends Atom.Atom<infer A> ? A : never =
      null;
    let presented: EnvironmentThread | null = null;
    return Atom.make((get) => {
      const value = get(native.threadAtom(ref));
      if (value !== previous) {
        previous = value;
        presented =
          value === null
            ? null
            : {
                ...presentThread(value.projection),
                environmentId: value.environmentId,
                projection: value.projection,
              };
      }
      return presented;
    }).pipe(Atom.setIdleTTL(0));
  });
  const select = <A>(read: (thread: EnvironmentThread | null) => A) =>
    Atom.family((key: string) =>
      Atom.make((get) => read(get(threads(key)))).pipe(Atom.setIdleTTL(0)),
    );
  const activities = select((thread) => thread?.activities ?? []);
  const messages = select((thread) => thread?.messages ?? []);
  const plans = select((thread) => thread?.proposedPlans ?? []);
  const checkpoints = select((thread) => thread?.checkpoints ?? []);
  const states = Atom.family((key: string) =>
    Atom.make((get) => viewCodeThreadState(get(native.stateAtom(parseThreadKey(key))))).pipe(
      Atom.setIdleTTL(0),
    ),
  );
  return {
    ...native,
    threadAtom: (ref: ScopedThreadRef) => threads(threadKey(ref)),
    stateAtom: (ref: ScopedThreadRef) => states(threadKey(ref)),
    activitiesAtom: (ref: ScopedThreadRef) => activities(threadKey(ref)),
    messagesAtom: (ref: ScopedThreadRef) => messages(threadKey(ref)),
    proposedPlansAtom: (ref: ScopedThreadRef) => plans(threadKey(ref)),
    checkpointsAtom: (ref: ScopedThreadRef) => checkpoints(threadKey(ref)),
  };
}

const shellKey = (thread: Pick<NativeThreadShell, "environmentId" | "id">) =>
  threadKey({ environmentId: thread.environmentId, threadId: thread.id });

/**
 * Drops the copy a moved chat left behind where this client also lists the chat it continues
 * as: they are one conversation. The copy's agents and side chats stayed on its computer and go
 * with it, or each would list as a chat of its own; one still working or waiting on the user
 * stays until it is done. Archived threads pass through for lists that show them.
 */
function dropMovedThreadCopies<T extends NativeThreadShell>(
  threads: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const copies = movedThreadCopyKeys(threads.filter((thread) => thread.archivedAt === null));
  if (copies.size === 0) return threads;
  const dropped = new Set(copies);
  const childrenOf = new Map<string, T[]>();
  for (const thread of threads) {
    const parentId = thread.lineage.parentThreadId;
    if (parentId === null || isListedThreadLineage(thread.lineage)) continue;
    const parentKey = threadKey({ environmentId: thread.environmentId, threadId: parentId });
    const siblings = childrenOf.get(parentKey);
    if (siblings === undefined) childrenOf.set(parentKey, [thread]);
    else siblings.push(thread);
  }
  // A Set's iteration also visits keys added during it, so this walks the whole subtree.
  for (const key of dropped) {
    for (const child of childrenOf.get(key) ?? []) {
      if (!isThreadWorking(child) && threadOwnNeed(child) === null) dropped.add(shellKey(child));
    }
  }
  return threads.filter((thread) => thread.archivedAt !== null || !dropped.has(shellKey(thread)));
}

/**
 * The tag filter's hidden threads as ViewCode's lists apply it. Upstream also hides every child
 * whose parent is not loaded while any environment hides tags; its rows never show children.
 * ViewCode's do, and a task delegated from a computer that is not connected, or an agent still
 * working under an archived lead, must stay listed. Such a child follows its own tags.
 */
function listHiddenThreadKeys(
  environments: Parameters<typeof hiddenThreadKeys>[0],
): ReadonlySet<string> {
  const loaded = new Set<string>();
  for (const { environmentId, threads } of environments) {
    for (const thread of threads) loaded.add(threadKey({ environmentId, threadId: thread.id }));
  }
  const missingParents = new Set<string>();
  const taggedOrphans = new Set<string>();
  for (const { environmentId, threads, hiddenTags } of environments) {
    for (const thread of threads) {
      const parentKey = visibilityParentKey(environmentId, thread);
      if (parentKey === null || loaded.has(parentKey)) continue;
      missingParents.add(parentKey);
      if (hiddenTags?.some((tag) => thread.tags?.includes(tag) === true) === true) {
        taggedOrphans.add(threadKey({ environmentId, threadId: thread.id }));
      }
    }
  }
  return hiddenThreadKeys(environments, taggedOrphans, missingParents);
}

/**
 * What ViewCode's lists show, on web and mobile. They draw a lead with its agents, so they
 * cannot read navigation's rows, which leave agents out. They hide what navigation hides, by
 * `listHiddenThreadKeys` and `dropMovedThreadCopies`. Point reads still find every thread.
 */
export function createListedThreadShellsAtom(
  native: Pick<
    ReturnType<typeof createEnvironmentThreadShellAtoms>,
    "threadShellsAtom" | "visibleThreadShellsAtom" | "hiddenThreadKeysAtom"
  >,
  hiddenThreadTagsAtom: Parameters<
    typeof createEnvironmentThreadShellAtoms
  >[0]["hiddenThreadTagsAtom"],
): Atom.Atom<ReadonlyArray<NativeThreadShell>> {
  return Atom.make((get) => {
    const visible = get(native.visibleThreadShellsAtom);
    const hidden = get(native.hiddenThreadKeysAtom);
    if (hidden.size === 0) return dropMovedThreadCopies(visible);
    const all = get(native.threadShellsAtom);
    const byEnvironment = new Map<EnvironmentId, NativeThreadShell["source"][]>();
    for (const thread of all) {
      const threads = byEnvironment.get(thread.environmentId);
      if (threads === undefined) byEnvironment.set(thread.environmentId, [thread.source]);
      else threads.push(thread.source);
    }
    const stillHidden = listHiddenThreadKeys(
      Array.from(byEnvironment, ([environmentId, threads]) => ({
        environmentId,
        threads,
        hiddenTags: get(hiddenThreadTagsAtom(environmentId)),
      })),
    );
    const shown = new Set(visible);
    return dropMovedThreadCopies(
      all.filter((thread) => {
        if (shown.has(thread)) return true;
        const key = shellKey(thread);
        return hidden.has(key) && !stillHidden.has(key);
      }),
    );
  }).pipe(Atom.withLabel("viewcode-listed-thread-shells"));
}

export function createViewCodeThreadShellAtoms(
  input: Parameters<typeof createEnvironmentThreadShellAtoms>[0],
) {
  const native = createEnvironmentThreadShellAtoms(input);
  type NativeShell =
    ReturnType<typeof native.threadShellAtom> extends Atom.Atom<infer A> ? NonNullable<A> : never;
  const shells = new WeakMap<NativeShell, EnvironmentThreadShell>();
  const present = (value: NativeShell): EnvironmentThreadShell => {
    let result = shells.get(value);
    if (result === undefined) {
      result = scopeThreadShell(value.environmentId, value.source);
      shells.set(value, result);
    }
    return result;
  };
  const lists = new WeakMap<
    Atom.Atom<ReadonlyArray<NativeShell>>,
    Atom.Atom<ReadonlyArray<EnvironmentThreadShell>>
  >();
  const presentList = (source: Atom.Atom<ReadonlyArray<NativeShell>>) => {
    let atom = lists.get(source);
    if (atom === undefined) {
      atom = Atom.make((get) => get(source).map(present));
      lists.set(source, atom);
    }
    return atom;
  };
  const byRef = Atom.family((key: string) =>
    Atom.make((get) => {
      const shell = get(native.threadShellAtom(parseThreadKey(key)));
      return shell === null ? null : present(shell);
    }),
  );
  const listedNative = createListedThreadShellsAtom(native, input.hiddenThreadTagsAtom);
  return {
    ...native,
    listedThreadShellsAtom: presentList(listedNative),
    nativeThreadShellsAtom: native.threadShellsAtom,
    /** The shell as the server sent it: the visit tracker reads its watermark and opens. */
    nativeThreadShellAtom: native.threadShellAtom,
    threadShellsAtom: presentList(native.threadShellsAtom),
    navigationThreadShellsAtom: presentList(native.navigationThreadShellsAtom),
    threadShellAtom: (ref: ScopedThreadRef) => byRef(threadKey(ref)),
    threadShellsForProjectRefsAtom: (
      refs: Parameters<typeof native.threadShellsForProjectRefsAtom>[0],
    ) => presentList(native.threadShellsForProjectRefsAtom(refs)),
  };
}

export function threadImagePayloadBytes(messages: ReadonlyArray<OrchestrationMessage>): number {
  return messages.reduce(
    (total, message) =>
      total +
      (message.attachments ?? []).reduce(
        (sum, attachment) => sum + (attachment.type === "image" ? attachment.sizeBytes : 0),
        0,
      ),
    0,
  );
}

const NO_UNDELIVERED_MESSAGES: ReadonlyMap<string, string> = new Map();
const UNDELIVERED_RUN_REASON = "The provider never started a turn for this message.";

/**
 * Sent user messages the provider never received, keyed by message id, with the
 * failure the run reported. A run that failed before its provider started a turn
 * (a refused turn start, or a failed run preparation) has no provider turn; its
 * message is in ViewCode's history but not in the provider's session, which is
 * what the agent resumes from. Only a message's latest run counts, so a retry
 * that got through clears it. Returns one shared empty map when there is none.
 */
export function undeliveredRunMessages(
  projection: Pick<
    OrchestrationV2ThreadProjection,
    "runs" | "attempts" | "providerTurns" | "turnItems"
  >,
): ReadonlyMap<string, string> {
  const latestRunByMessage = new Map<string, OrchestrationV2ThreadProjection["runs"][number]>();
  for (const run of projection.runs) {
    const latest = latestRunByMessage.get(run.userMessageId);
    if (latest === undefined || run.ordinal > latest.ordinal)
      latestRunByMessage.set(run.userMessageId, run);
  }
  let result: Map<string, string> | undefined;
  for (const [messageId, run] of latestRunByMessage) {
    if (run.status !== "failed") continue;
    const attempts = projection.attempts.filter((attempt) => attempt.runId === run.id);
    const started = projection.providerTurns.some((turn) =>
      attempts.some(
        (attempt) => turn.runAttemptId === attempt.id || turn.id === attempt.providerTurnId,
      ),
    );
    if (started) continue;
    const failure = projection.turnItems.findLast(
      (item) => item.type === "error" && item.runId === run.id,
    );
    result ??= new Map();
    result.set(
      messageId,
      failure?.type === "error" ? failure.failure.message : UNDELIVERED_RUN_REASON,
    );
  }
  return result ?? NO_UNDELIVERED_MESSAGES;
}
