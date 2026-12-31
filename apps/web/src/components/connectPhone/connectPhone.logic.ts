import { AUTH_PAIRING_CREDENTIAL_MAX_TTL_SECONDS } from "@t3tools/contracts/auth";
import type { DesktopLanReachability, DesktopServerExposureMode } from "@t3tools/contracts/ipc";
import type {
  AdvertisedEndpoint,
  ViewCodeRelaySetupState,
  ViewCodeRelaySetupStep,
  ViewCodeRelayState,
} from "@t3tools/contracts/remoteAccess";

/** How long a code minted by the dialog lives; the server caps it at the same value. */
export const CONNECT_PHONE_CODE_TTL_SECONDS = AUTH_PAIRING_CREDENTIAL_MAX_TTL_SECONDS;

/** An address the phone can dial, and how the dialog names it. */
export interface PhoneEndpoint {
  readonly id: string;
  readonly label: string;
  readonly httpBaseUrl: string;
  /** Only this computer can open it: a QR for it would make the phone dial itself. */
  readonly loopback: boolean;
  /** Same-network address the desktop app itself serves, the one a firewall can block. */
  readonly lan: boolean;
}

export type ConnectPhoneState =
  | { readonly kind: "loading" }
  /** No local server here (hosted app, or the desktop's local environment is off). */
  | { readonly kind: "no-server" }
  /** Connected, but this session may not create pairing links. */
  | { readonly kind: "no-permission" }
  /** Desktop in socket-only mode: turning on network access relaunches the app. */
  | { readonly kind: "needs-network-access" }
  /** Network access is on, but no address other devices can reach was found. */
  | { readonly kind: "no-address" }
  | {
      readonly kind: "ready";
      readonly endpoints: ReadonlyArray<PhoneEndpoint>;
      /** Desktop with network access on: the dialog offers the way back to no-port mode. */
      readonly canTurnOff: boolean;
    };

const REACHABILITY_ORDER: Record<AdvertisedEndpoint["reachability"], number> = {
  lan: 0,
  "private-network": 1,
  public: 2,
  loopback: 3,
};

function isTailscaleHttpsEndpoint(endpoint: AdvertisedEndpoint): boolean {
  return endpoint.id.startsWith("tailscale-magicdns:");
}

/**
 * The same-Wi-Fi addresses a phone can use, best first. They only listen while
 * network access is on. Tailscale HTTPS is its own tab.
 */
export function selectPhoneEndpoints(input: {
  readonly endpoints: ReadonlyArray<AdvertisedEndpoint>;
  readonly exposureMode: DesktopServerExposureMode;
}): PhoneEndpoint[] {
  return input.endpoints
    .filter(
      (endpoint) =>
        !isTailscaleHttpsEndpoint(endpoint) &&
        input.exposureMode === "network-accessible" &&
        endpoint.status !== "unavailable" &&
        endpoint.reachability !== "loopback",
    )
    .toSorted(
      (left, right) =>
        Number(right.isDefault === true) - Number(left.isDefault === true) ||
        REACHABILITY_ORDER[left.reachability] - REACHABILITY_ORDER[right.reachability],
    )
    .map((endpoint) => ({
      id: endpoint.id,
      label: endpoint.label,
      httpBaseUrl: endpoint.httpBaseUrl,
      loopback: false,
      lan: endpoint.reachability === "lan",
    }));
}

/** Which kind of device the dialog is pairing. Phones scan a QR; computers get the link. */
export type ConnectDevice = "phone" | "computer";

/** `host` shares this computer, `join` adds another computer to this app. */
export type ComputerDirection = "host" | "join";

/**
 * What the dialog shows: the picker, or one of its three tiles. `join` (Another computer) needs
 * no local server, network access or restart; `phone` and `share` show this computer's own code.
 */
export type ConnectView = "home" | "phone" | "join" | "share";

/** The view an entry point lands on: the picker unless it names a device. */
export function resolveConnectView(
  target:
    | { readonly device: ConnectDevice; readonly direction?: ComputerDirection | undefined }
    | undefined,
): ConnectView {
  if (target === undefined) return "home";
  if (target.device === "phone") return "phone";
  return target.direction === "join" ? "join" : target.direction === "host" ? "share" : "home";
}

/**
 * The view a relaunch reopens on. Only the two views that show this computer's code restart the
 * app; anything unreadable is the phone view.
 */
export function parseResumeView(stored: string | null): ConnectView {
  return stored === "share" ? "share" : "phone";
}

/**
 * `quick` and `tailscale` are the ways to reach this computer from anywhere;
 * the dialog shows them under one "Anywhere" tab, Quick connect first. ViewCode
 * does not offer upstream's hosted T3 Connect tunnel: Quick connect does that
 * job on the user's own Cloudflare account.
 */
export type ConnectMode = "local" | "quick" | "tailscale";

/** The methods under the Anywhere tab, in the order they are offered. */
export const ANYWHERE_MODES = ["quick", "tailscale"] as const;
export type AnywhereMode = (typeof ANYWHERE_MODES)[number];

export function isAnywhereMode(mode: ConnectMode): mode is AnywhereMode {
  return mode !== "local";
}

/**
 * The methods to offer. Same Wi-Fi and Quick connect are always there (Quick
 * connect explains its own setup). Tailscale appears only when the desktop
 * found the Tailscale CLI on disk (found is not running; that check waits
 * until the user turns it on), so people without Tailscale never see it.
 */
export function resolveConnectModes(input: {
  readonly tailscaleInstalled: boolean;
}): ReadonlyArray<ConnectMode> {
  return ["local", "quick", ...(input.tailscaleInstalled ? (["tailscale"] as const) : [])];
}

/** A remembered tab that is no longer offered falls back to the first one. */
export function resolveSelectedMode(
  selected: ConnectMode,
  modes: ReadonlyArray<ConnectMode>,
): ConnectMode {
  return modes.includes(selected) ? selected : (modes[0] ?? "local");
}

export type TailscaleView =
  /** Serve is up: the QR uses this address. */
  | { readonly kind: "ready"; readonly endpoint: PhoneEndpoint }
  /** Serve is on, but Tailscale gave no address: not running or not signed in. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "off" };

export function resolveTailscaleView(input: {
  readonly serveEnabled: boolean;
  readonly endpoints: ReadonlyArray<AdvertisedEndpoint>;
}): TailscaleView {
  const endpoint = input.endpoints.find(
    (candidate) => isTailscaleHttpsEndpoint(candidate) && candidate.status === "available",
  );
  if (endpoint) {
    return {
      kind: "ready",
      endpoint: {
        id: endpoint.id,
        label: endpoint.label,
        httpBaseUrl: endpoint.httpBaseUrl,
        loopback: false,
        lan: false,
      },
    };
  }
  return input.serveEnabled ? { kind: "unavailable" } : { kind: "off" };
}

export type QuickConnectView =
  /** The connection state has not arrived yet. */
  | { readonly kind: "loading" }
  /** No relay address and secret are stored: offer setup. */
  | { readonly kind: "not-set-up" }
  /** Set up but switched off. */
  | { readonly kind: "off" }
  | { readonly kind: "connecting" }
  | { readonly kind: "reconnecting"; readonly reason: string | null }
  /** The network refuses the relay's certificate; retries continue quietly. */
  | { readonly kind: "blocked"; readonly reason: string | null }
  /** The relay refused this computer's secret; only setup again helps. */
  | { readonly kind: "auth-failed"; readonly reason: string | null }
  | { readonly kind: "ready"; readonly baseUrl: string; readonly host: string };

/** What the Quick connect tab shows. The QR appears only while the relay connection is up. */
export function resolveQuickConnectView(relay: ViewCodeRelayState | null): QuickConnectView {
  if (relay === null) return { kind: "loading" };
  if (!relay.configured) return { kind: "not-set-up" };
  const reason = relay.reason ?? null;
  switch (relay.status) {
    case "off":
      return { kind: "off" };
    case "connecting":
      return { kind: "connecting" };
    case "reconnecting":
      return { kind: "reconnecting", reason };
    case "blocked":
      return { kind: "blocked", reason };
    case "auth-failed":
      return { kind: "auth-failed", reason };
    case "connected": {
      if (relay.httpBaseUrl === undefined) return { kind: "connecting" };
      try {
        return { kind: "ready", baseUrl: relay.httpBaseUrl, host: new URL(relay.httpBaseUrl).host };
      } catch {
        return { kind: "not-set-up" };
      }
    }
  }
}

/** One line for Settings → Connections; a running setup says which step it is on. */
export function describeQuickConnectStatus(
  view: QuickConnectView,
  setup: ViewCodeRelaySetupState | null = null,
): string {
  if (setup?.status === "running") return setup.message ?? "Setting up…";
  if (
    setup?.status === "needs-account" ||
    setup?.status === "needs-subdomain" ||
    setup?.status === "failed"
  ) {
    return setup.message ?? "Setup did not finish.";
  }
  switch (view.kind) {
    case "loading":
      return "Checking…";
    case "not-set-up":
      return "Not set up. Connect it to your own free Cloudflare account.";
    case "off":
      return "Off.";
    case "connecting":
      return "Connecting to your relay…";
    case "reconnecting":
      return view.reason ? `Reconnecting. ${view.reason}` : "Reconnecting to your relay…";
    case "blocked":
      return view.reason ?? "This network's certificate is not trusted; still trying.";
    case "auth-failed":
      return view.reason ?? "The relay did not accept this computer's secret.";
    case "ready":
      return `Connected through ${view.host}.`;
  }
}

/** The setup checklist as the person sees it; tool checks count as signing in. */
const QUICK_CONNECT_SETUP_STEPS: ReadonlyArray<{
  readonly label: string;
  readonly steps: ReadonlyArray<ViewCodeRelaySetupStep>;
}> = [
  { label: "Signing in to Cloudflare", steps: ["checking-tools", "signing-in"] },
  { label: "Setting up your relay", steps: ["deploying"] },
  { label: "Securing it", steps: ["storing-secret"] },
  { label: "Checking it works", steps: ["verifying"] },
];

/**
 * Each checklist row's state for the step that is running now. The running
 * step's message becomes the current row's `note` when it says more than the
 * label (creating a workers.dev address, waiting for the network).
 */
export function resolveSetupChecklist(
  step: ViewCodeRelaySetupStep | undefined,
  message?: string,
): ReadonlyArray<{
  readonly label: string;
  readonly state: "done" | "current" | "pending";
  readonly note?: string;
}> {
  const current = step ?? "checking-tools";
  const currentIndex = QUICK_CONNECT_SETUP_STEPS.findIndex((row) => row.steps.includes(current));
  return QUICK_CONNECT_SETUP_STEPS.map((row, index) => {
    const state = index < currentIndex ? "done" : index === currentIndex ? "current" : "pending";
    const saysMore =
      state === "current" && message !== undefined && message.replace(/…$/u, "") !== row.label;
    return { label: row.label, state, ...(saysMore ? { note: message } : {}) };
  });
}

/** Whole minutes from `sinceMs` to `nowMs`: 0 when unknown, or ahead of this clock. */
export function minutesSince(sinceMs: number | undefined, nowMs: number): number {
  if (sinceMs === undefined) return 0;
  return Math.max(0, Math.floor((nowMs - sinceMs) / 60_000));
}

/** The elapsed-time label, "3 min"; null under a minute, where a count says nothing. */
export function formatMinutes(minutes: number): string | null {
  return minutes < 1 ? null : `${minutes} min`;
}

/** Steps that run Cloudflare's tool, which the server stops if it never finishes. */
const TOOL_STEPS: ReadonlySet<ViewCodeRelaySetupStep> = new Set([
  "checking-tools",
  "deploying",
  "storing-secret",
]);
const SETUP_STEP_PATIENCE_MINUTES = 2;

/** Said under a tool step that has run unusually long; null while it has not. */
export function describeSlowSetupStep(
  step: ViewCodeRelaySetupStep | undefined,
  minutes: number,
): string | null {
  if (step === undefined || !TOOL_STEPS.has(step)) return null;
  if (minutes < SETUP_STEP_PATIENCE_MINUTES) return null;
  return "Taking longer than usual; the first time can take a few minutes. If it does not finish, setup stops and you can try again.";
}

/**
 * How long the dialog shows "Connecting to your relay…" with a spinner. After
 * that it explains instead: the connector keeps trying on its own, but a
 * spinner that never ends tells the person nothing.
 */
export const RELAY_CONNECT_PATIENCE_MINUTES = 2;

export const CLOUDFLARE_SIGN_UP_URL = "https://dash.cloudflare.com/sign-up";
/** Workers & Pages of whichever account the person picks, where the workers.dev subdomain is chosen. */
export const CLOUDFLARE_WORKERS_URL = "https://dash.cloudflare.com/?to=/:account/workers-and-pages";
export const NODE_DOWNLOAD_URL = "https://nodejs.org";

export const QUICK_CONNECT_STABLE_NOTE = "Pair once; it reconnects on its own.";

/** Shown wherever a Quick connect code is: the relay is not end-to-end encrypted. One line
 * (user decision): the dialog read as a wall of caveats. */
export const QUICK_CONNECT_TRAFFIC_NOTE =
  "Not end-to-end encrypted: your Cloudflare Worker and your network can read the traffic.";

export function resolveConnectPhoneState(input: {
  /** Null outside the desktop app. */
  readonly desktop: {
    readonly localEnvironmentDisabled: boolean;
    /** Null while the desktop's network state loads. */
    readonly network: {
      readonly exposureMode: DesktopServerExposureMode;
      readonly endpoints: ReadonlyArray<AdvertisedEndpoint>;
    } | null;
  } | null;
  /** Web only: the connected server's session, or null while it loads. */
  readonly web: {
    readonly hasServer: boolean;
    readonly canManageAccess: boolean;
    readonly origin: string;
    readonly originIsLoopback: boolean;
  } | null;
}): ConnectPhoneState {
  const { desktop, web } = input;
  if (desktop) {
    if (desktop.localEnvironmentDisabled) return { kind: "no-server" };
    if (!desktop.network) return { kind: "loading" };
    const endpoints = selectPhoneEndpoints(desktop.network);
    const networkAccessible = desktop.network.exposureMode === "network-accessible";
    if (endpoints.length > 0) {
      return { kind: "ready", endpoints, canTurnOff: networkAccessible };
    }
    return networkAccessible ? { kind: "no-address" } : { kind: "needs-network-access" };
  }
  if (!web) return { kind: "loading" };
  if (!web.hasServer) return { kind: "no-server" };
  if (!web.canManageAccess) return { kind: "no-permission" };
  return {
    kind: "ready",
    endpoints: [
      {
        id: "current-origin",
        label: new URL(web.origin).host,
        httpBaseUrl: web.origin,
        loopback: web.originIsLoopback,
        lan: false,
      },
    ],
    canTurnOff: false,
  };
}

/**
 * "Turn on and restart" relaunches the desktop app, which loses the open
 * dialog. It leaves this flag behind so the relaunched app opens straight to
 * the QR code. The flag holds a timestamp: if no relaunch happens, a stale
 * flag must not pop the dialog on some later launch.
 */
export const CONNECT_PHONE_RESUME_KEY = "viewcode:open-connect-phone";
const CONNECT_PHONE_RESUME_WINDOW_MS = 2 * 60_000;

export function shouldResumeConnectPhone(stored: string | null, nowMs: number): boolean {
  if (stored === null) return false;
  const setAtMs = Number(stored);
  return (
    Number.isFinite(setAtMs) &&
    nowMs - setAtMs >= 0 &&
    nowMs - setAtMs <= CONNECT_PHONE_RESUME_WINDOW_MS
  );
}

/**
 * Tracks one pairing code through its life. A code is "paired" once the
 * server removes its link before expiry, which it does when a device
 * consumes it. The link has to have been seen first: the access snapshot can
 * arrive before the freshly created link shows up in it.
 */
export function resolvePairingCodeStatus(input: {
  readonly expiresAtMs: number;
  readonly nowMs: number;
  readonly seenInSnapshot: boolean;
  readonly inSnapshot: boolean;
}): "active" | "paired" | "expired" {
  if (input.seenInSnapshot && !input.inSnapshot) {
    return input.nowMs < input.expiresAtMs ? "paired" : "expired";
  }
  return input.nowMs < input.expiresAtMs ? "active" : "expired";
}

/** The static "Expires at" text: clock time only, so nothing repaints per second. */
export function formatPairingExpiry(expiresAtMs: number, locale?: string): string {
  return new Date(expiresAtMs).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}

/**
 * Whether to ask the desktop to call its own LAN address. Only the desktop
 * shell can (web and `npx t3` clients skip it), and only for the address the
 * desktop itself serves.
 */
export function canTestLanReachability(input: {
  readonly canCheck: boolean;
  readonly endpoint: Pick<PhoneEndpoint, "lan"> | undefined;
}): boolean {
  return input.canCheck && input.endpoint?.lan === true;
}

export const LAN_BLOCKED_MESSAGE =
  "This computer is blocking incoming connections to ViewCode, usually its firewall. Allow incoming connections for ViewCode in the firewall settings, or use the Anywhere tab instead.";

export const LAN_UNREACHABLE_MESSAGE =
  "The ViewCode server is not reachable, even from this computer. Restart ViewCode and open this again.";

/**
 * The warning for a self-test result, or null when there is nothing to warn
 * about. A result for another address (the network changed mid-test) says
 * nothing about the address on screen.
 */
export function describeLanReachability(
  result: DesktopLanReachability | null,
  shownBaseUrl: string,
): string | null {
  if (result === null || result.url === null) return null;
  try {
    if (new URL(result.url).origin !== new URL(shownBaseUrl).origin) return null;
  } catch {
    return null;
  }
  switch (result.status) {
    case "lan-blocked":
      return LAN_BLOCKED_MESSAGE;
    case "unreachable":
      return LAN_UNREACHABLE_MESSAGE;
    case "ok":
    case "not-applicable":
      return null;
  }
}

/**
 * Where a finished Connect reports. Back or closing the dialog removes the form while the other
 * computer is still answering: a failure then has no form to show in, and a success must not
 * close whichever view is open by then.
 */
export function resolveJoinResult(input: {
  /** The form that started the connect is still on screen. */
  readonly formShown: boolean;
  /** Null when the computer connected. */
  readonly error: string | null;
}): { readonly closeDialog: boolean; readonly errorPlace: "form" | "toast" | null } {
  if (input.error !== null) {
    return { closeDialog: false, errorPlace: input.formShown ? "form" : "toast" };
  }
  return { closeDialog: input.formShown, errorPlace: null };
}
