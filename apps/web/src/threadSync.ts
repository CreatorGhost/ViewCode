import type { EnvironmentThreadStatus } from "@t3tools/client-runtime/state/threads";
import { mSource, msg } from "gt-react";

import type { MessageResolver } from "./i18n/messages";

export type ThreadSyncPhase = "loading" | "syncing" | "failed" | "stalled";

export function resolveThreadSyncPhase(input: {
  readonly detailExists: boolean;
  readonly shellExists: boolean;
  readonly status: EnvironmentThreadStatus;
  readonly hasError: boolean;
  /** The first load stopped making progress while connected. */
  readonly stalled?: boolean;
}): ThreadSyncPhase | null {
  if (!input.shellExists) {
    return null;
  }

  switch (input.status) {
    case "empty":
    case "cached":
    case "synchronizing":
      if (!input.detailExists) return input.stalled === true ? "stalled" : "loading";
      return input.hasError ? "failed" : "syncing";
    case "deleted":
    case "live":
      return null;
  }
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
