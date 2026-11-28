import type { Wakeups } from "@t3tools/client-runtime/connection";
import type { AuthClientMetadataDeviceType } from "@t3tools/contracts";

const PHONE_BROWSER_RECONNECT_AFTER_MS = 10_000;

/**
 * The wakeup for a page that became visible again. Phone and tablet browsers
 * kill a hidden page's socket without a close event, so they take the short
 * probe instead of waiting out the long one on a dead socket. A desktop
 * browser keeps a hidden tab's socket, and the desktop app is never a phone.
 */
export function visibleWakeup(input: {
  readonly deviceType: AuthClientMetadataDeviceType;
  readonly hiddenForMs: number | null;
}): Wakeups.ConnectionWakeup {
  if (input.deviceType !== "mobile" && input.deviceType !== "tablet") {
    return "application-active";
  }
  return input.hiddenForMs !== null && input.hiddenForMs >= PHONE_BROWSER_RECONNECT_AFTER_MS
    ? "application-active-reconnect"
    : "application-active-probe";
}

/**
 * Tracks how long the page was hidden and returns the wakeup when it shows
 * again. Wall-clock time, because a monotonic clock can stop while the phone
 * sleeps.
 */
export function makeVisibilityWakeups(
  deviceType: AuthClientMetadataDeviceType | undefined,
  now: () => number = Date.now,
) {
  let hiddenAtMs: number | null = null;
  return (visibility: DocumentVisibilityState): Wakeups.ConnectionWakeup | null => {
    if (visibility !== "visible") {
      hiddenAtMs ??= now();
      return null;
    }
    const hiddenForMs = hiddenAtMs === null ? null : now() - hiddenAtMs;
    hiddenAtMs = null;
    return visibleWakeup({ deviceType: deviceType ?? "unknown", hiddenForMs });
  };
}
