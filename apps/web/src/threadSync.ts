import {
  resolveThreadSyncPhase as resolveClientThreadSyncPhase,
  type ThreadSyncPhase as ClientThreadSyncPhase,
} from "@t3tools/client-runtime/state/threads";
import { mSource, msg } from "gt-react";

import type { MessageResolver } from "./i18n/messages";

/** ViewCode adds "stalled": the first load stopped making progress while connected. */
export type ThreadSyncPhase = ClientThreadSyncPhase | "stalled";

export function resolveThreadSyncPhase({
  stalled,
  ...input
}: Parameters<typeof resolveClientThreadSyncPhase>[0] & {
  readonly stalled?: boolean;
}): ThreadSyncPhase | null {
  const phase = resolveClientThreadSyncPhase(input);
  return phase === "loading" && stalled === true ? "stalled" : phase;
}

export function threadSyncLabel(
  phase: ThreadSyncPhase,
  resolve: MessageResolver = mSource,
): string {
  switch (phase) {
    case "loading":
      return resolve(msg("Loading messages..."));
    case "syncing":
      return resolve(msg("Syncing messages..."));
    case "failed":
      return resolve(msg("Could not sync messages"));
    case "stalled":
      return resolve(msg("Messages are not loading. Reload to try again."));
  }
}
