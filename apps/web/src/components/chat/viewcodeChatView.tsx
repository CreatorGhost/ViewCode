import type {
  EnvironmentId,
  OrchestrationV2ThreadProjection,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { undeliveredRunMessages } from "@t3tools/client-runtime/viewcodeThreadAtoms";

import { useSpeakModeAutoplay } from "~/hooks/useSpeakMode";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useThreadProjection } from "~/state/entities";
import { environmentThreadDetails } from "~/state/threads";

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

/**
 * The full projection as it stood when the quiet one last changed. ViewCode's composer notices
 * read no streamed text, so they follow the quiet projection's renders; `quiet` is the key that
 * makes a cached read of this go stale.
 */
export function readQuietThreadProjection(
  ref: ScopedThreadRef | null,
  quiet: ThreadStructure | null,
): OrchestrationV2ThreadProjection | null {
  if (ref === null || quiet === null) return null;
  return appAtomRegistry.get(environmentThreadDetails.threadAtom(ref))?.projection ?? null;
}

/** Sent messages whose run failed before the provider got them ("Not delivered"). */
export function undeliveredQuietRunMessages(projection: ThreadStructure | null) {
  if (projection === null) return undefined;
  return undeliveredRunMessages({
    runs: projection.runs,
    attempts: projection.attempts,
    providerTurns: projection.providerTurns,
    // Only error items decide it, and those carry no streamed fields.
    turnItems: projection.turnItems.filter(
      (item): item is Extract<typeof item, { readonly type: "error" }> => item.type === "error",
    ),
  });
}
