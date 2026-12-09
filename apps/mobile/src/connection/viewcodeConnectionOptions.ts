/**
 * ViewCode: connection options for phones, kept out of runtime.ts so an upstream merge cannot
 * silently replace them. Upstream's "saved" route order on Android made every connect away
 * from home wait 2.5 s on the LAN route before Quick connect.
 */
export const VIEWCODE_MOBILE_CONNECTION_OPTIONS = {
  routeOrder: "responsive",
  // A Mac that slept for minutes is retried every 10-20 s instead of up to every 5 minutes.
  retryMaxDelayMs: 20_000,
} as const;
