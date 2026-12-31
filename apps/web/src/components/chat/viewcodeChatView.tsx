import type { EnvironmentId, RunId } from "@t3tools/contracts/baseSchemas";
import { USAGE_RESUME_ACTIVITY_KIND } from "@t3tools/contracts/agentControl";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  ThreadStructure,
  ThreadStructureVisibleTurnItem,
} from "@t3tools/client-runtime/state/models";
import { sameData } from "@t3tools/client-runtime/state/same-data";
import { isCompleteTurnItemRow } from "@t3tools/client-runtime/state/threads";
import { viewCodeThread } from "@t3tools/client-runtime/viewcodeThread";
import { undeliveredRunMessages } from "@t3tools/client-runtime/viewcodeThreadAtoms";
import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";

import { useSpeakModeAutoplay } from "~/hooks/useSpeakMode";
import { deriveTimelineEntriesFromVisibleTurnItems } from "~/session-logic";
import { useThreadProjection } from "~/state/entities";
import { environmentThreadDetails } from "~/state/threads";
import { deriveLiveEditedFiles } from "./liveEditedFiles.logic";

/**
 * ViewCode speak mode for the thread on screen. It needs each finished reply's text, so it
 * follows the streamed projection; mounted on its own, a streamed reply re-renders only this,
 * not ChatView, which reads the quiet projection.
 */
export function ViewCodeSpeakModeAutoplay(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const thread = useThreadProjection(props.threadRef);
  useSpeakModeAutoplay({
    environmentId: props.environmentId,
    threadKey:
      thread === null || props.threadRef === null ? null : scopedThreadKey(props.threadRef),
    projection: thread,
  });
  return null;
}

const BANNER_ACTIVITY_KINDS: ReadonlySet<string> = new Set([
  USAGE_RESUME_ACTIVITY_KIND,
  "runtime.warning",
]);

/**
 * What ViewCode's composer notices read of a thread, held while it stays equal, so a tool call
 * does not render the chat screen. None of it is streamed text, so it is read again only when
 * the thread's quiet structure changes.
 */
const bannerThreadAtomFamily = Atom.family((key: string) => {
  const ref = parseScopedThreadKey(key);
  return Atom.make((get) => {
    if (ref === null || get(environmentThreadDetails.quietThreadAtom(ref)) === null) return null;
    const projection = get.once(environmentThreadDetails.threadAtom(ref))?.projection;
    if (!projection) return null;
    const thread = viewCodeThread(projection);
    return {
      model: thread.modelSelection.model,
      activities: thread.activities.filter((activity) => BANNER_ACTIVITY_KINDS.has(activity.kind)),
      imageMessages: thread.messages.filter((message) =>
        message.attachments?.some((attachment) => attachment.type === "image"),
      ),
      session:
        thread.session === null
          ? null
          : { status: thread.session.status, providerName: thread.session.providerName },
      latestTurn: thread.latestTurn,
    };
  }).pipe(Atom.withEquality(sameData), Atom.setIdleTTL(0));
});
const NO_BANNER_THREAD_ATOM = Atom.make(null);

export function useViewCodeBannerThread(ref: ScopedThreadRef | null) {
  return useAtomValue(
    ref === null ? NO_BANNER_THREAD_ATOM : bannerThreadAtomFamily(scopedThreadKey(ref)),
  );
}

export type ViewCodeBannerThread = ReturnType<typeof useViewCodeBannerThread>;

/** Sent messages whose run failed before the provider got them ("Not delivered"), by message id. */
export function selectUndeliveredMessages(structure: ThreadStructure | null) {
  if (structure === null) return undefined;
  return [
    ...undeliveredRunMessages({
      runs: structure.runs,
      attempts: structure.attempts,
      providerTurns: structure.providerTurns,
      // Only error items decide it, and those carry no streamed fields.
      turnItems: structure.turnItems.filter(
        (item): item is Extract<typeof item, { readonly type: "error" }> => item.type === "error",
      ),
    }),
  ];
}

type Rows = ReadonlyArray<ThreadStructureVisibleTurnItem>;

const makeLiveEditedFilesSelector = Atom.family(
  (runId: RunId | null) =>
    (rows: Rows): ReadonlyArray<string> =>
      runId === null
        ? []
        : deriveLiveEditedFiles(
            deriveTimelineEntriesFromVisibleTurnItems({
              visibleTurnItems: rows
                .filter((row) => row.item.runId === runId)
                .filter(isCompleteTurnItemRow),
              optimisticMessages: [],
            }).flatMap((entry) => (entry.kind === "work" ? [entry.entry] : [])),
            runId,
          ),
);

/** The files the running turn has edited so far. One selector per run, as the row atoms need. */
export const liveEditedFilesSelector = (runId: RunId | null) => makeLiveEditedFilesSelector(runId);
