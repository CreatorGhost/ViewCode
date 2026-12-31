import { managedCapabilityDenial } from "@t3tools/client-runtime/contract-labels";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthAccessWriteScope, type AuthPairingCredentialResult } from "@t3tools/contracts/auth";
import type { DesktopLanReachability } from "@t3tools/contracts/ipc";
import * as DateTime from "effect/DateTime";
import {
  CheckIcon,
  ChevronLeftIcon,
  CopyIcon,
  LaptopIcon,
  SmartphoneIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { type FormEvent, Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { create } from "zustand";

import { namedClipboardTarget, useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { isLocalEnvironmentDisabled } from "../../localEnvironment";
import { environmentCatalog } from "~/connection/catalog";
import { connectPairing as connectPairingAtom } from "~/connection/onboarding";
import { isLoopbackHostname } from "~/environments/primary/target";
import {
  createServerPairingCredential,
  revokeServerPairingLink,
} from "~/environments/primary/auth";
import { useEnvironmentSessionState } from "~/state/session";
import { authEnvironment } from "~/state/auth";
import {
  desktopNetworkAccessStateAtom,
  refreshDesktopNetworkAccessState,
} from "~/state/desktopNetworkAccess";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { usePrimaryManagedPolicy } from "~/state/managedPolicy";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { parsePairingUrlFields } from "../settings/ConnectionsSettings.logic";
import { resolveDirectPairingUrl } from "@t3tools/client-runtime/environment-access";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { QRCodeSvg } from "../ui/qr-code";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { JoinComputerArt, PhoneArt, ShareComputerArt } from "./ConnectDeviceArt";
import { QuickConnectPhone } from "./QuickConnectPhone";
import { TailscalePhone } from "./TailscalePhone";
import {
  CONNECT_PHONE_CODE_TTL_SECONDS,
  CONNECT_PHONE_RESUME_KEY,
  type AnywhereMode,
  type ComputerDirection,
  type ConnectDevice,
  type ConnectMode,
  type ConnectPhoneState,
  type ConnectView,
  ANYWHERE_MODES,
  describeLanReachability,
  formatPairingExpiry,
  isAnywhereMode,
  parseResumeView,
  resolveConnectView,
  QUICK_CONNECT_STABLE_NOTE,
  type PhoneEndpoint,
  resolveConnectModes,
  resolveConnectPhoneState,
  resolvePairingCodeStatus,
  resolveSelectedMode,
  resolveJoinResult,
  shouldResumeConnectPhone,
  canTestLanReachability,
} from "./connectPhone.logic";
import { useTailscalePhoneAccess } from "./useTailscalePhoneAccess";

const CONNECT_PHONE_MODE_KEY = "viewcode:connect-phone-mode";
const CONNECT_PHONE_VIEW_KEY = "viewcode:connect-phone-view";
const useConnectPhoneDialogStore = create<{
  open: boolean;
  /** The picker, or the tile that was chosen from it. */
  view: ConnectView;
  mode: ConnectMode;
  /** The last method picked under Anywhere, restored when switching back from Same Wi-Fi. */
  anywhere: AnywhereMode;
}>(() => ({
  open: false,
  view: "home",
  mode: "local",
  anywhere: "quick",
}));

function selectConnectMode(mode: ConnectMode): void {
  useConnectPhoneDialogStore.setState(isAnywhereMode(mode) ? { mode, anywhere: mode } : { mode });
}

/** Opens the dialog on the Phone view (settings). */
export function openConnectPhoneDialog(mode?: ConnectMode): void {
  if (mode !== undefined) selectConnectMode(mode);
  useConnectPhoneDialogStore.setState({ open: true, view: "phone" });
}

/**
 * Opens "Connect device" from anywhere (rail, sidebar, command palette): on the picker, or
 * straight on a tile's view when one is named.
 */
export function openConnectDeviceDialog(target?: {
  readonly device: ConnectDevice;
  readonly direction?: ComputerDirection;
}): void {
  useConnectPhoneDialogStore.setState({ open: true, view: resolveConnectView(target) });
}

export function useConnectPhoneDialogOpen(): boolean {
  return useConnectPhoneDialogStore((state) => state.open);
}

function writeResumeFlag(): void {
  try {
    window.localStorage.setItem(CONNECT_PHONE_RESUME_KEY, String(Date.now()));
    const { mode, view } = useConnectPhoneDialogStore.getState();
    window.localStorage.setItem(CONNECT_PHONE_MODE_KEY, mode);
    window.localStorage.setItem(CONNECT_PHONE_VIEW_KEY, view);
  } catch {
    // Without storage the relaunched app just doesn't reopen the dialog.
  }
}

function takeResumeFlag(): boolean {
  try {
    const stored = window.localStorage.getItem(CONNECT_PHONE_RESUME_KEY);
    if (stored === null) return false;
    window.localStorage.removeItem(CONNECT_PHONE_RESUME_KEY);
    const resume = shouldResumeConnectPhone(stored, Date.now());
    const storedMode = window.localStorage.getItem(CONNECT_PHONE_MODE_KEY);
    if (resume && storedMode === "tailscale") {
      selectConnectMode(storedMode);
    }
    window.localStorage.removeItem(CONNECT_PHONE_MODE_KEY);
    if (resume) {
      useConnectPhoneDialogStore.setState({
        open: true,
        view: parseResumeView(window.localStorage.getItem(CONNECT_PHONE_VIEW_KEY)),
      });
    }
    window.localStorage.removeItem(CONNECT_PHONE_VIEW_KEY);
    return resume;
  } catch {
    return false;
  }
}

function clearResumeFlag(): void {
  try {
    window.localStorage.removeItem(CONNECT_PHONE_RESUME_KEY);
    window.localStorage.removeItem(CONNECT_PHONE_MODE_KEY);
    window.localStorage.removeItem(CONNECT_PHONE_VIEW_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Mounted once at the app root. Reopens the dialog after a "Turn on and restart" relaunch. */
export function ConnectPhoneDialogHost() {
  const open = useConnectPhoneDialogStore((state) => state.open);
  useEffect(() => {
    takeResumeFlag();
  }, []);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => useConnectPhoneDialogStore.setState({ open: next })}
    >
      {/* The popup mounts its content only while open, so nothing below runs when closed. */}
      <DialogPopup className="max-w-lg">
        <ConnectDeviceDialogContent />
      </DialogPopup>
    </Dialog>
  );
}

const MODE_LABELS: Record<ConnectMode, string> = {
  local: "Same Wi-Fi",
  quick: "Quick connect",
  tailscale: "Tailscale",
};

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function useConnectPhoneState(): ConnectPhoneState {
  const desktopBridge = window.desktopBridge;
  const localEnvironmentDisabled = isLocalEnvironmentDisabled();
  const desktopNetwork = useEnvironmentQuery(
    desktopBridge && !localEnvironmentDisabled ? desktopNetworkAccessStateAtom : null,
  );
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const session = useEnvironmentSessionState(primaryEnvironmentId);
  if (desktopBridge) {
    const snapshot = desktopNetwork.data;
    return resolveConnectPhoneState({
      desktop: {
        localEnvironmentDisabled,
        network: snapshot
          ? {
              exposureMode: snapshot.serverExposureState.mode,
              endpoints: snapshot.advertisedEndpoints,
            }
          : null,
      },
      web: null,
    });
  }
  const sessionData = primaryEnvironmentId === null ? null : session.data;
  const web =
    sessionData !== null
      ? {
          hasServer: sessionData.authenticated,
          canManageAccess: sessionData.authenticated
            ? (sessionData.scopes?.includes(AuthAccessWriteScope) ?? false)
            : false,
          origin: window.location.origin,
          originIsLoopback: isLoopbackHostname(window.location.hostname),
        }
      : primaryEnvironmentId === null || session.hasError
        ? { hasServer: false, canManageAccess: false, origin: "", originIsLoopback: false }
        : null;
  return resolveConnectPhoneState({ desktop: null, web });
}

const VIEW_TITLES: Record<Exclude<ConnectView, "home">, string> = {
  phone: "Phone",
  join: "Another computer",
  share: "This computer",
};

function showConnectView(view: ConnectView): void {
  useConnectPhoneDialogStore.setState({ view });
}

function ConnectDeviceDialogContent() {
  const view = useConnectPhoneDialogStore((value) => value.view);
  if (view === "home") return <DevicePicker />;
  if (view === "join") {
    return (
      <>
        <DialogHeader>
          <BackButton />
          <DialogTitle>{VIEW_TITLES.join}</DialogTitle>
          <DialogDescription>Paste its link.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <JoinComputerBody />
        </DialogPanel>
      </>
    );
  }
  return <HostDeviceContent device={view === "phone" ? "phone" : "computer"} />;
}

function BackButton({ disabled = false }: { disabled?: boolean }) {
  return (
    <Button
      size="xs"
      variant="ghost-muted"
      className="-ms-2 self-start"
      disabled={disabled}
      onClick={() => showConnectView("home")}
    >
      <ChevronLeftIcon />
      Back
    </Button>
  );
}

const DEVICE_TILES = [
  { view: "phone", Art: PhoneArt, name: "Phone", hint: "Use ViewCode on your phone" },
  {
    view: "join",
    Art: JoinComputerArt,
    name: "Another computer",
    hint: "Open a laptop or server from here",
  },
  {
    view: "share",
    Art: ShareComputerArt,
    name: "This computer",
    hint: "Make it a server others can use",
  },
] as const;

function DevicePicker() {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Connect device</DialogTitle>
        <DialogDescription>What do you want to connect?</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {DEVICE_TILES.map(({ view, Art, name, hint }) => (
            <button
              key={view}
              type="button"
              className="group flex cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 text-start outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset sm:flex-col sm:gap-0 sm:px-2.5 sm:pt-4 sm:pb-3.5 sm:text-center"
              onClick={() => showConnectView(view)}
            >
              <Art className="h-12 w-16 shrink-0 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary sm:mb-2.5 sm:h-14 sm:w-[4.625rem]" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold">{name}</span>
                <span className="text-xs text-pretty text-muted-foreground">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </DialogPanel>
    </>
  );
}

/** Phone and This computer: both show this computer's own pairing code. */
function HostDeviceContent({ device }: { device: ConnectDevice }) {
  const state = useConnectPhoneState();
  // IT can forbid remote clients; the server would refuse, so the button is not offered.
  const remoteClientsDenial = managedCapabilityDenial(usePrimaryManagedPolicy(), "remoteClients");
  const tailscale = useTailscalePhoneAccess();
  const modes = resolveConnectModes({
    tailscaleInstalled: tailscale.access?.installed === true,
  });
  const mode = resolveSelectedMode(
    useConnectPhoneDialogStore((value) => value.mode),
    modes,
  );
  const anywhereModes = ANYWHERE_MODES.filter((value) => modes.includes(value));
  const rememberedAnywhere = useConnectPhoneDialogStore((value) => value.anywhere);
  const anywhereMode = anywhereModes.includes(rememberedAnywhere)
    ? rememberedAnywhere
    : (anywhereModes[0] ?? "quick");
  // The advertised address goes stale when Wi-Fi or a VPN changes, so each
  // open asks the desktop for a fresh snapshot instead of trusting the cache.
  useEffect(() => {
    if (window.desktopBridge) refreshDesktopNetworkAccessState();
  }, []);
  const [pendingMode, setPendingMode] = useState<"on" | "off" | null>(null);
  const [confirmingTurnOff, setConfirmingTurnOff] = useState(false);
  const [exposureError, setExposureError] = useState<string | null>(null);

  const setNetworkAccess = async (enabled: boolean) => {
    const bridge = window.desktopBridge;
    if (!bridge) return;
    setPendingMode(enabled ? "on" : "off");
    setExposureError(null);
    // The relaunch can land before this call resolves, so the flag goes first.
    if (enabled) writeResumeFlag();
    const operation = await settlePromise(async () => {
      await bridge.setServerExposureMode(enabled ? "network-accessible" : "local-only");
      refreshDesktopNetworkAccessState();
      setConfirmingTurnOff(false);
    });

    setPendingMode(null);

    if (operation._tag === "Failure") {
      const error = squashAtomCommandFailure(operation);
      if (enabled) clearResumeFlag();
      setExposureError(errorMessage(error, "Could not change network access."));
    }
  };

  return (
    <>
      <DialogHeader>
        <BackButton disabled={pendingMode !== null} />
        <DialogTitle>{VIEW_TITLES[device === "phone" ? "phone" : "share"]}</DialogTitle>
        {device === "phone" ? (
          <DialogDescription>Use ViewCode from your phone.</DialogDescription>
        ) : null}
        <ToggleGroup
          aria-label={device === "phone" ? "Phone connection" : "Computer connection"}
          value={[mode === "local" ? "local" : "anywhere"]}
          disabled={pendingMode !== null}
          onValueChange={(values) => {
            const next = values[0];
            if (next === "local") selectConnectMode("local");
            else if (next === "anywhere") selectConnectMode(anywhereMode);
          }}
        >
          <Toggle value="local">Same Wi-Fi</Toggle>
          <Toggle value="anywhere">Anywhere</Toggle>
        </ToggleGroup>
        {anywhereModes.length > 1 && mode !== "local" ? (
          <ToggleGroup
            aria-label="Anywhere method"
            value={[mode]}
            disabled={pendingMode !== null}
            onValueChange={(values) => {
              const next = values[0];
              if (next === "quick" || next === "tailscale") {
                selectConnectMode(next);
              }
            }}
          >
            {anywhereModes.map((value) => (
              <Toggle key={value} value={value}>
                {MODE_LABELS[value]}
              </Toggle>
            ))}
          </ToggleGroup>
        ) : null}
      </DialogHeader>
      {mode === "quick" ? (
        <DialogPanel>
          {state.kind === "no-server" || state.kind === "no-permission" ? (
            <NotReadyBody state={state} device={device} />
          ) : (
            <QuickConnectPhone
              device={device}
              renderQr={(baseUrl, host) => (
                <ReadyBody
                  bare
                  device={device}
                  endpoints={[
                    {
                      id: "quick-connect",
                      label: host,
                      httpBaseUrl: baseUrl,
                      loopback: false,
                      lan: false,
                    },
                  ]}
                  note={QUICK_CONNECT_STABLE_NOTE}
                />
              )}
            />
          )}
        </DialogPanel>
      ) : mode === "tailscale" ? (
        <DialogPanel>
          <TailscalePhone
            device={device}
            onBeforeRestart={writeResumeFlag}
            renderQr={(endpoint) => (
              <ReadyBody
                bare
                device={device}
                endpoints={[endpoint]}
                note={
                  device === "phone"
                    ? "Works while this computer and your phone are both on your tailnet."
                    : "Works while both computers are on your tailnet."
                }
              />
            )}
          />
        </DialogPanel>
      ) : state.kind === "ready" ? (
        <ReadyBody device={device} endpoints={state.endpoints}>
          {exposureError ? (
            <Alert variant="error">
              <AlertDescription>{exposureError}</AlertDescription>
            </Alert>
          ) : null}
        </ReadyBody>
      ) : (
        <DialogPanel>
          <NotReadyBody state={state} device={device} />
          {state.kind === "needs-network-access" && remoteClientsDenial ? (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <AlertDescription>{remoteClientsDenial}</AlertDescription>
            </Alert>
          ) : null}
          {exposureError ? (
            <Alert variant="error">
              <AlertDescription>{exposureError}</AlertDescription>
            </Alert>
          ) : null}
        </DialogPanel>
      )}
      {mode !== "local" ? null : state.kind === "needs-network-access" ? (
        remoteClientsDenial ? null : (
          <DialogFooter>
            <Button disabled={pendingMode !== null} onClick={() => void setNetworkAccess(true)}>
              {pendingMode === "on" ? <Spinner size="sm" /> : null}
              Turn on and restart
            </Button>
          </DialogFooter>
        )
      ) : state.kind === "ready" && state.canTurnOff ? (
        <DialogFooter className="sm:justify-between">
          {confirmingTurnOff ? (
            <>
              <p className="self-center text-xs text-muted-foreground">
                Local-network connections will stop. ViewCode restarts.
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  disabled={pendingMode !== null}
                  onClick={() => setConfirmingTurnOff(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={pendingMode !== null}
                  onClick={() => void setNetworkAccess(false)}
                >
                  {pendingMode === "off" ? <Spinner size="sm" /> : null}
                  Turn off and restart
                </Button>
              </div>
            </>
          ) : (
            <Button variant="ghost-destructive" onClick={() => setConfirmingTurnOff(true)}>
              Turn off local network access
            </Button>
          )}
        </DialogFooter>
      ) : null}
    </>
  );
}

function NotReadyBody({
  state,
  device,
}: {
  state: Exclude<ConnectPhoneState, { kind: "ready" }>;
  device: ConnectDevice;
}) {
  if (device === "computer" && state.kind !== "loading") {
    return (
      <>
        <ShareStatus>Sharing is off</ShareStatus>
        <p className="text-center text-sm text-balance">{SHARE_NOT_READY[state.kind]}</p>
      </>
    );
  }
  switch (state.kind) {
    case "loading":
      return (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      );
    case "needs-network-access":
      return (
        <p className="text-sm">
          Your phone needs ViewCode to listen on your network. ViewCode will restart once.
        </p>
      );
    case "no-address":
      return (
        <p className="text-sm">
          Phone access is on, but this computer has no network address a phone can reach. Join a
          Wi-Fi network or Tailscale, then open this again.
        </p>
      );
    case "no-permission":
      return (
        <p className="text-sm">
          This browser can't create pairing codes for the server it's connected to. Open Connect
          device in the ViewCode desktop app on the computer running the server.
        </p>
      );
    case "no-server":
      return (
        <p className="text-sm">
          There is no ViewCode server on this device for a phone to connect to. Open Connect device
          in the ViewCode desktop app on the computer you want to control.
        </p>
      );
  }
}

const SHARE_NOT_READY: Record<Exclude<ConnectPhoneState["kind"], "ready" | "loading">, string> = {
  "needs-network-access":
    "ViewCode restarts once to listen on your network. Anywhere needs no restart.",
  "no-address":
    "This computer has no network address another computer can reach. Join Wi-Fi or Tailscale, then open this again.",
  "no-permission":
    "This browser can't make links for its server. Open Connect device in the ViewCode desktop app on that computer.",
  "no-server": "Nothing to share on this device. Go back and choose Another computer.",
};

/** The picture and one-line status that head the This computer view. */
function ShareStatus({ on = false, children }: { on?: boolean; children: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <ShareComputerArt
        className={`h-20 w-[6.625rem] ${on ? "text-primary" : "text-muted-foreground"}`}
      />
      <p className="text-sm font-semibold">{children}</p>
    </div>
  );
}

type PairingCode = {
  readonly id: string;
  readonly credential: string;
  readonly expiresAtMs: number;
  readonly seenInSnapshot: boolean;
};

function toPairingCode(created: AuthPairingCredentialResult): PairingCode {
  return {
    id: created.id,
    credential: created.credential,
    expiresAtMs: DateTime.toEpochMillis(created.expiresAt),
    seenInSnapshot: false,
  };
}

const CREATE_CODE_TIMEOUT_MS = 30_000;
const CREATE_CODE_TIMEOUT_MESSAGE =
  "The server did not answer with a pairing code within 30 seconds. Make a new code to try again.";

function revokeUnused(code: PairingCode | null): void {
  if (code === null || code.expiresAtMs <= Date.now()) return;
  // An unused one-time code should not outlive the dialog that showed it.
  void revokeServerPairingLink(code.id).catch(() => undefined);
}

/**
 * Creates a one-time pairing code on mount and on each `createCode`, and
 * tracks it until a device uses it or it expires.
 */
function usePairingCode(endpointId: string, label: string) {
  const [counter, setCounter] = useState(0);
  // A new address (the network changed) gets a fresh code, like a manual refresh. So does
  // the other device tab: the label is what the host lists the paired device under.
  const request = `${counter}:${endpointId}:${label}`;
  const [result, setResult] = useState<{
    readonly request: string;
    readonly code: PairingCode | null;
    readonly error: string | null;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // The code still worth revoking when the dialog closes.
  const liveCodeRef = useRef<PairingCode | null>(null);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const code = result?.code ?? null;

  useEffect(() => {
    let cancelled = false;
    let timedOut = false;
    // The QR box spins while this runs, so it gets a deadline: past it the
    // person sees an error with New code, and a late code is revoked.
    const deadline = window.setTimeout(() => {
      timedOut = true;
      if (cancelled) return;
      setResult({ request, code: null, error: CREATE_CODE_TIMEOUT_MESSAGE });
    }, CREATE_CODE_TIMEOUT_MS);
    createServerPairingCredential({
      label,
      ttlSeconds: CONNECT_PHONE_CODE_TTL_SECONDS,
    }).then(
      (created) => {
        window.clearTimeout(deadline);
        const next = toPairingCode(created);
        if (cancelled || timedOut) {
          revokeUnused(next);
          return;
        }
        revokeUnused(liveCodeRef.current);
        liveCodeRef.current = next;
        setNowMs(Date.now());
        setResult({ request, code: next, error: null });
      },
      (cause: unknown) => {
        window.clearTimeout(deadline);
        if (cancelled || timedOut) return;
        setResult({
          request,
          code: null,
          error: errorMessage(cause, "Could not create a pairing code."),
        });
      },
    );
    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
    };
  }, [request, label]);

  useEffect(
    () => () => {
      revokeUnused(liveCodeRef.current);
      liveCodeRef.current = null;
    },
    [],
  );

  const access = useEnvironmentQuery(
    code !== null && primaryEnvironmentId !== null
      ? authEnvironment.accessChanges({ environmentId: primaryEnvironmentId, input: null })
      : null,
  );
  const inSnapshot =
    code !== null && access.data?.type === "snapshot"
      ? access.data.payload.pairingLinks.some((link) => link.id === code.id)
      : false;
  if (result && code && inSnapshot && !code.seenInSnapshot) {
    setResult({ ...result, code: { ...code, seenInSnapshot: true } });
  }

  const status =
    code === null
      ? null
      : resolvePairingCodeStatus({
          expiresAtMs: code.expiresAtMs,
          nowMs,
          seenInSnapshot: code.seenInSnapshot,
          inSnapshot,
        });
  // A used code is gone server-side; there is nothing left to revoke.
  useEffect(() => {
    if (status === "paired") liveCodeRef.current = null;
  }, [status]);

  // One timer flips the code to expired; nothing repaints in between.
  useEffect(() => {
    if (code === null) return;
    const delay = code.expiresAtMs - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setNowMs(Date.now()), delay + 250);
    return () => window.clearTimeout(timer);
  }, [code]);

  const createCode = () => setCounter((current) => current + 1);
  return {
    code,
    status,
    error: result?.error ?? null,
    isCreating: result?.request !== request,
    createCode,
  };
}

/**
 * Asks the desktop to call its own LAN address over HTTP: once for each
 * address shown while the dialog is open, and again from "Test again". Web
 * and `npx t3` clients have no desktop bridge and never offer it.
 */
function useLanSelfTest(endpoint: PhoneEndpoint | undefined) {
  const check = window.desktopBridge?.checkLanReachability;
  const available = canTestLanReachability({ canCheck: check !== undefined, endpoint });
  const url = endpoint?.httpBaseUrl ?? "";
  const [run, setRun] = useState<{ readonly url: string; readonly id: number } | null>(null);
  const [settled, setSettled] = useState<{
    readonly id: number;
    readonly value: DesktopLanReachability | null;
  } | null>(null);
  const current = run !== null && run.url === url ? run : null;
  useEffect(() => {
    if (current === null || check === undefined) return;
    let cancelled = false;
    check().then(
      (value) => {
        if (!cancelled) setSettled({ id: current.id, value });
      },
      () => {
        if (!cancelled) setSettled({ id: current.id, value: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [check, current]);
  const start = () => setRun((previous) => ({ url, id: (previous?.id ?? 0) + 1 }));
  // The dialog mounts this only while open, so this runs once per open.
  const autoTestedUrl = useRef<string | null>(null);
  useEffect(() => {
    if (!available || autoTestedUrl.current === url) return;
    autoTestedUrl.current = url;
    start();
  }, [available, start, url]);
  const done = current !== null && settled?.id === current.id;
  return {
    available,
    checking: available && current !== null && !done,
    result: available && done ? settled.value : null,
    start,
  };
}

function ReadyBody({
  device,
  endpoints,
  children,
  bare = false,
  note = "Works on the same Wi-Fi as this computer.",
}: {
  /** A phone scans the QR; another computer gets the link to paste. */
  device: ConnectDevice;
  endpoints: ReadonlyArray<PhoneEndpoint>;
  children?: ReactNode;
  /** Render inside a panel the caller already provides. */
  bare?: boolean;
  note?: string;
}) {
  const [endpointId, setEndpointId] = useState<string | null>(null);
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: namedClipboardTarget("pairing link"),
  });
  const endpoint = endpoints.find((candidate) => candidate.id === endpointId) ?? endpoints[0];
  const {
    code,
    status,
    error,
    isCreating,
    createCode: createFreshCode,
  } = usePairingCode(endpoint?.id ?? "", device === "phone" ? "Phone" : "Computer");
  const forComputer = device === "computer";
  // No QR to reserve room for between computers, so the placeholder is a short strip.
  const boxSize = forComputer ? "h-14 w-full" : "size-62";
  const lanTest = useLanSelfTest(endpoint);
  const createCode = () => {
    if (window.desktopBridge) refreshDesktopNetworkAccessState();
    createFreshCode();
  };
  if (!endpoint) return null;
  const pairingUrl = code ? resolveDirectPairingUrl(endpoint.httpBaseUrl, code.credential) : null;
  const lanWarning = describeLanReachability(lanTest.result, endpoint.httpBaseUrl);

  const shareOn = pairingUrl !== null && status === "active" && !endpoint.loopback && !error;

  const Panel = bare ? Fragment : DialogPanel;
  return (
    <Panel>
      {forComputer ? (
        <ShareStatus on={shareOn}>
          {shareOn
            ? "Sharing is on"
            : status === "paired"
              ? "Computer connected"
              : status === "expired"
                ? "This link expired"
                : "Getting a link…"}
        </ShareStatus>
      ) : (
        <ol className="space-y-1.5 text-sm">
          <Step n={1}>Install ViewCode from the App Store or Google Play.</Step>
          <Step n={2}>Open it and tap Add environment.</Step>
          <Step n={3}>Scan this code.</Step>
        </ol>
      )}

      <div className="flex flex-col items-center gap-3">
        {endpoint.loopback ? (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertDescription>
              This page is open at {endpoint.label}, which only this computer can reach. Open
              ViewCode at this computer's network address, or use the desktop app.
            </AlertDescription>
          </Alert>
        ) : error ? (
          <Alert variant="error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : pairingUrl && status === "active" && forComputer ? (
          <div className="flex w-full items-center gap-2.5 rounded-lg border border-dashed border-primary/50 bg-primary/6 py-2 ps-3 pe-2">
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{pairingUrl}</span>
            <Button size="sm" onClick={() => copyToClipboard(pairingUrl, undefined)}>
              {isCopied ? <CheckIcon /> : <CopyIcon />}
              {isCopied ? "Copied" : "Copy link"}
            </Button>
          </div>
        ) : pairingUrl && status === "active" ? (
          <div className="rounded-xl bg-white p-3">
            <QRCodeSvg
              value={pairingUrl}
              size={224}
              level="M"
              marginSize={1}
              title="Pairing code for the ViewCode mobile app"
            />
          </div>
        ) : forComputer && (status === "paired" || status === "expired") ? null : status ===
          "paired" ? (
          <div
            className={`flex ${boxSize} flex-col items-center justify-center gap-2 rounded-xl border text-center`}
          >
            <CheckIcon className="size-6 text-success" />
            <p className="text-sm font-medium">Phone connected</p>
            <p className="px-6 text-xs text-muted-foreground">
              Each code works once. Make a new one for another device.
            </p>
          </div>
        ) : status === "expired" ? (
          <div
            className={`flex ${boxSize} flex-col items-center justify-center gap-2 rounded-xl border text-center`}
          >
            <p className="text-sm font-medium">This code expired</p>
          </div>
        ) : (
          <div className={`flex ${boxSize} items-center justify-center rounded-xl border`}>
            <Spinner />
          </div>
        )}

        {lanTest.checking ? (
          forComputer ? null : (
            <p className="text-xs text-muted-foreground">
              Checking that phones can reach this computer…
            </p>
          )
        ) : lanWarning ? (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertDescription>{lanWarning}</AlertDescription>
          </Alert>
        ) : lanTest.result?.status === "ok" && !forComputer ? (
          <p className="text-xs text-muted-foreground">Phones on this network can reach it.</p>
        ) : null}
        {lanTest.available && !lanTest.checking && (!forComputer || lanWarning) ? (
          <Button size="xs" variant="ghost" onClick={lanTest.start}>
            {lanTest.result === null ? "Test this network" : "Test again"}
          </Button>
        ) : null}

        {code && status === "active" && !endpoint.loopback ? (
          <p className="text-center text-xs text-muted-foreground">
            {forComputer
              ? "Paste it on the other computer. Works once, until"
              : "This code works once. Expires at"}{" "}
            {formatPairingExpiry(code.expiresAtMs)}.
          </p>
        ) : null}

        {!endpoint.loopback && (status === "expired" || status === "paired" || error) ? (
          <Button size="sm" disabled={isCreating} onClick={createCode}>
            {isCreating ? <Spinner size="sm" /> : null}
            {forComputer ? "New link" : "New code"}
          </Button>
        ) : null}
      </div>

      {!forComputer && code && pairingUrl && status === "active" && !endpoint.loopback ? (
        <div className="space-y-1.5">
          <InputGroup>
            <InputGroupInput
              size="sm"
              readOnly
              value={pairingUrl}
              aria-label="Pairing link"
              onFocus={(event) => event.currentTarget.select()}
            />
            <InputGroupAddon align="inline-end">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Copy pairing link"
                onClick={() => copyToClipboard(pairingUrl, undefined)}
              >
                {isCopied ? <CheckIcon /> : <CopyIcon />}
              </Button>
            </InputGroupAddon>
          </InputGroup>
        </div>
      ) : null}

      <div
        className={
          forComputer && endpoints.length < 2 ? "hidden" : "space-y-2 text-xs text-muted-foreground"
        }
      >
        <div className="flex items-center gap-2">
          {forComputer ? (
            <LaptopIcon className="size-3.5 shrink-0" />
          ) : (
            <SmartphoneIcon className="size-3.5 shrink-0" />
          )}
          {endpoints.length > 1 ? (
            <Select
              value={endpoint.id}
              onValueChange={(value) => {
                if (typeof value === "string") setEndpointId(value);
              }}
            >
              <SelectTrigger size="xs" aria-label="Network address the code uses">
                <SelectValue>{describeEndpoint(endpoint)}</SelectValue>
              </SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>
                {endpoints.map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id}>
                    {describeEndpoint(candidate)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ) : (
            <span className="min-w-0 truncate">Uses {describeEndpoint(endpoint)}</span>
          )}
        </div>
        {forComputer ? null : <p>{note}</p>}
      </div>
      {children}
    </Panel>
  );
}

/**
 * Adds another computer to this app from a pairing link made there. Needs nothing from the
 * local server, so it also works in an app that has none.
 */
function JoinComputerBody() {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const connectPairing = useAtomCommand(connectPairingAtom, { reportFailure: false });
  // Back and closing the dialog don't stop a connect on its way.
  const formShown = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tracks whether this form is still mounted when a connect that outlives it answers
  useEffect(() => {
    formShown.current = true;
    return () => {
      formShown.current = false;
    };
  }, []);

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    const fields = parsePairingUrlFields(link);
    if (!fields) {
      setError("That is not a pairing link.");
      return;
    }
    setConnecting(true);
    setError(null);
    const result = await connectPairing(fields);
    if (formShown.current) setConnecting(false);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      const cause = squashAtomCommandFailure(result);
      const message = thrownErrorMessage(cause) ?? "Could not connect to that computer.";
      const { errorPlace } = resolveJoinResult({ formShown: formShown.current, error: message });
      if (errorPlace === "form") setError(message);
      else toastManager.add({ type: "error", title: message });
      return;
    }
    const label = appAtomRegistry.get(environmentCatalog.catalogValueAtom).entries.get(result.value)
      ?.target.label;
    if (resolveJoinResult({ formShown: formShown.current, error: null }).closeDialog)
      useConnectPhoneDialogStore.setState({ open: false });
    toastManager.add({
      type: "success",
      title: label ? `Connected to ${label}` : "Computer connected",
      description: "Its projects and chats are now in the sidebar.",
    });
  };

  return (
    <form className="space-y-3" onSubmit={(event) => void connect(event)}>
      <div className="flex gap-2">
        <Input
          autoFocus
          value={link}
          aria-label="Pairing link from the other computer"
          placeholder="Paste link"
          disabled={connecting}
          onChange={(event) => {
            setLink(event.target.value);
            setError(null);
          }}
        />
        <Button type="submit" disabled={connecting || link.trim() === ""}>
          {connecting ? <Spinner size="sm" /> : null}
          Connect
        </Button>
      </div>
      {error ? (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}

function describeEndpoint(endpoint: PhoneEndpoint): string {
  try {
    const host = new URL(endpoint.httpBaseUrl).host;
    return host === endpoint.label ? host : `${endpoint.label} · ${host}`;
  } catch {
    return endpoint.label;
  }
}

function Step({ n, children }: { n: number; children: string }) {
  return (
    <li className="flex items-baseline gap-2.5">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}
