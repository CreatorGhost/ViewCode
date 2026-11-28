import { useDelayedStatus } from "../../lib/useDelayedStatus";

/**
 * Holds back the connection pill until the interruption has lasted past the
 * show delay, so a reconnect that finishes at once never flashes it. Once
 * shown it follows the live status, and it hides as soon as that clears.
 */
export function useDelayedConnectionStatus<A extends { readonly label: string }>(
  status: A | null,
): A | null {
  const shownLabel = useDelayedStatus("connection", status?.label ?? null);
  return shownLabel === null ? null : status;
}
