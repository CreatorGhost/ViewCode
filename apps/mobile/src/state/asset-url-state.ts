import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";
import type { AssetUrlState as SharedAssetUrlState } from "@t3tools/client-runtime/state/assets";

export type AssetUrlFailureReason = "disconnected" | "failed" | "missing-file-access";

/** The shared state plus a reason on failure, so previews can offer the right retry. */
export type AssetUrlState =
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Failure"; readonly reason: AssetUrlFailureReason }
  | Extract<SharedAssetUrlState, { readonly _tag: "Success" }>;

/**
 * Folds the shared asset URL state with the environment connection phase. A
 * dead environment wins over everything else: even a resolved URL is
 * unreachable there, and a failed query is caused by the outage, not the file.
 */
export function deriveAssetUrlState(input: {
  readonly connectionPhase: EnvironmentConnectionPhase;
  readonly shared: SharedAssetUrlState;
  /**
   * Readers that fetch from the URL when asked (playback, web views, file text) cannot use one
   * while the environment is down. A rendered image does not fetch again: it is in the image cache.
   */
  readonly requiresConnection?: boolean;
}): AssetUrlState {
  if (input.shared._tag === "Success" && input.requiresConnection !== true) {
    return input.shared;
  }
  if (
    input.connectionPhase === "offline" ||
    input.connectionPhase === "reconnecting" ||
    input.connectionPhase === "error" ||
    input.connectionPhase === "unsupported"
  ) {
    return { _tag: "Failure", reason: "disconnected" };
  }
  if (input.shared._tag === "Failure" && input.shared.reason === "missing-file-access") {
    return { _tag: "Failure", reason: "missing-file-access" };
  }
  if (input.shared._tag === "Success") {
    return input.shared;
  }
  switch (input.connectionPhase) {
    // available means idle before dialing. A query failure there means disconnected, not missing file.
    case "available":
      return input.shared._tag === "Failure"
        ? { _tag: "Failure", reason: "disconnected" }
        : { _tag: "Loading" };
    case "connecting":
      return { _tag: "Loading" };
    case "connected":
      return input.shared._tag === "Failure"
        ? { _tag: "Failure", reason: "failed" }
        : { _tag: "Loading" };
  }
}
