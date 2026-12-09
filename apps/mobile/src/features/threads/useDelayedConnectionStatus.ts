import { useDelayedStatus } from "../../lib/useDelayedStatus";

/**
 * ViewCode: a resume that replaces a dead socket over Quick connect often takes 1-1.5 s, so a
 * shorter delay flashed "Reconnecting" on returns that recovered by themselves.
 */
export const CONNECTION_STATUS_SHOW_DELAY_MS = 1_500;

/**
 * Holds back the connection pill until the interruption has lasted past the
 * show delay, so a reconnect that finishes at once never flashes it. Once
 * shown it follows the live status, and it hides as soon as that clears.
 */
export function useDelayedConnectionStatus<A extends { readonly label: string }>(
  status: A | null,
): A | null {
  const shownLabel = useDelayedStatus(
    "connection",
    status?.label ?? null,
    CONNECTION_STATUS_SHOW_DELAY_MS,
  );
  return shownLabel === null ? null : status;
}
