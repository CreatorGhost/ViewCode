import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  ComputerUseActivityEntry,
  ComputerUseApprovals,
  ComputerUseScreen,
  ComputerUseMode,
  ComputerUseStatus,
} from "@t3tools/contracts/computerUse";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { CheckIcon, ChevronRightIcon, CircleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type SVGProps } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";

import { useThreadShell } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { cn } from "~/lib/utils";
import { toastManager } from "../ui/toast";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { mSource } from "gt-react";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import {
  COMPUTER_USE_ACTIVITY_EMPTY,
  COMPUTER_USE_APPROVALS,
  COMPUTER_USE_APPROVALS_LABELS,
  COMPUTER_USE_SCREEN_DESCRIPTION,
  COMPUTER_USE_SCREEN_LABELS,
  COMPUTER_USE_SCREENS,
  COMPUTER_USE_GETTING_STARTED_STEPS,
  COMPUTER_USE_MIXED_SUMMARY,
  COMPUTER_USE_MODES,
  COMPUTER_USE_MODE_LABELS,
  COMPUTER_USE_MODE_SUMMARIES,
  computerUseMoreStartsOpen,
  describeComputerUseApprovals,
  describeComputerUseStatus,
  showsComputerUseApprovals,
} from "./ComputerUseSetting.logic";
import {
  SettingResetButton,
  SettingsRow,
  useSettingsControlLock,
  useSettingsSearchTargetId,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useSettingsScope } from "./SettingsScopeContext";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

type StatusState =
  | { readonly phase: "loading" }
  | { readonly phase: "ready"; readonly status: ComputerUseStatus }
  | { readonly phase: "error"; readonly message: string };

const SETTING_KEYS = ["computerUse"] as const;
const APPROVALS_SETTING_KEYS = ["computerUseApprovals"] as const;
const SCREEN_SETTING_KEYS = ["computerUseScreen"] as const;
const MORE_SETTING_KEYS = ["computerUseApprovals", "computerUseScreen"] as const;

/**
 * What the selected environment's machine can do right now, fetched when this
 * mounts (the caller remounts it when the mode or environment changes), and
 * on "Check again". It is a
 * command rather than a cached query: Accessibility can be granted or revoked
 * at any moment, and the answer is about the server's machine, not the
 * browser's.
 */
function ComputerUsePermissions({
  environmentId,
  askForAccess = false,
}: {
  readonly environmentId: EnvironmentId;
  /** Just switched on from Off: open macOS's permission flow at once if Accessibility is missing. */
  readonly askForAccess?: boolean;
}) {
  const getStatus = useAtomCommand(serverEnvironment.getComputerUseStatus, {
    reportFailure: false,
  });
  const [state, setState] = useState<StatusState>({ phase: "loading" });
  // Only the latest request may write state; a slow earlier answer is stale.
  const latestRequest = useRef(0);

  const fetchStatus = useStableCallback(async (targetEnvironmentId: EnvironmentId) => {
    const request = ++latestRequest.current;
    const result = await getStatus({ environmentId: targetEnvironmentId, input: {} });
    if (request !== latestRequest.current) return;
    if (result._tag === "Success") {
      setState({ phase: "ready", status: result.value });
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    const cause = squashAtomCommandFailure(result);
    setState({
      phase: "error",
      message:
        cause instanceof Error && cause.message
          ? cause.message
          : "Couldn't check computer use on this machine.",
    });
  });

  useEffect(() => {
    void fetchStatus(environmentId);
    return () => {
      latestRequest.current++;
    };
  }, [environmentId, fetchStatus]);

  // The Mac this window runs on serves this environment: macOS can be asked directly, and its
  // own prompt (with a button to the pane) is how ViewCode gets into the Accessibility list.
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const bridge = typeof window === "undefined" ? undefined : window.desktopBridge;
  const grantsHere =
    bridge?.getClientPlatform?.() === "darwin" &&
    bridge.openSystemSettings !== undefined &&
    primaryEnvironmentId === environmentId;
  const [trustedHere, setTrustedHere] = useState<boolean | null>(null);
  const [screenHere, setScreenHere] = useState<boolean | null>(null);
  const latestTrustRequest = useRef(0);
  const readTrustHere = useStableCallback(async (canGrant: boolean, desktop: typeof bridge) => {
    const request = ++latestTrustRequest.current;
    if (!canGrant || !desktop?.checkSystemPermission) return null;
    const [trusted, screen] = await Promise.all([
      desktop.checkSystemPermission("accessibility").catch(() => null),
      desktop.checkSystemPermission("screen-recording").catch(() => null),
    ]);
    if (request !== latestTrustRequest.current) return null;
    setTrustedHere(trusted);
    setScreenHere(screen);
    return trusted;
  });
  const allowAccess = useStableCallback(async (pane: "accessibility" | "screen-recording") => {
    const opened = await bridge?.openSystemSettings?.(pane).catch(() => false);
    if (opened === false) {
      toastManager.add({
        type: "error",
        title: "Could not open System Settings",
        description:
          pane === "accessibility"
            ? "Open Privacy & Security → Accessibility and turn on ViewCode."
            : "Open Privacy & Security → Screen Recording and turn on ViewCode.",
      });
    }
  });
  useEffect(() => {
    void readTrustHere(grantsHere, bridge).then((trusted) => {
      if (askForAccess && trusted === false) void allowAccess("accessibility");
    });
    return () => {
      latestTrustRequest.current++;
    };
  }, [bridge, grantsHere, readTrustHere, askForAccess, allowAccess]);

  const check = () => {
    const request = ++latestRequest.current;
    setState({ phase: "loading" });
    void (async () => {
      // Still not allowed: bring up macOS's own prompt rather than only asking again.
      const trusted = await readTrustHere(grantsHere, bridge);
      if (request !== latestRequest.current) return;
      if (trusted === false) await allowAccess("accessibility");
      if (request !== latestRequest.current) return;
      await fetchStatus(environmentId);
    })();
  };

  const status = state.phase === "ready" ? state.status : null;
  const described = status ? describeComputerUseStatus(status) : null;
  // macOS says this app is not trusted yet: believe that, whatever the server's probe made of it.
  const accessibilityGranted =
    status?.accessibility === "granted" && !(grantsHere && trustedHere === false);
  const screenKnownHere = grantsHere && screenHere !== null;
  const waitingOnGrant =
    grantsHere &&
    status?.driverAvailable === true &&
    (!accessibilityGranted || screenHere === false);

  // The grant happens in System Settings, so coming back to this window is when it can have
  // changed. Reading on that one event ticks the row without a timer.
  useEffect(() => {
    if (!waitingOnGrant) return;
    const recheck = () => {
      void readTrustHere(true, bridge).then(() => fetchStatus(environmentId));
    };
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [waitingOnGrant, bridge, environmentId, readTrustHere, fetchStatus]);

  const problem =
    state.phase === "error"
      ? state.message
      : described && status && !status.driverAvailable
        ? described.message
        : null;

  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      {problem !== null ? (
        <p className="flex items-start gap-1.5 py-1">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {problem}
        </p>
      ) : status === null ? (
        <p className="py-1">Checking…</p>
      ) : (
        <ul>
          <ComputerUsePermissionRow
            name="Accessibility"
            granted={accessibilityGranted}
            {...(grantsHere
              ? { onAllow: () => void allowAccess("accessibility") }
              : described && !described.ready
                ? { note: described.message }
                : {})}
          />
          {status.platform === "darwin" ? (
            <ComputerUsePermissionRow
              name="Screen Recording"
              granted={screenKnownHere ? screenHere : null}
              {...(screenKnownHere
                ? { onAllow: () => void allowAccess("screen-recording") }
                : { note: "Needed for screenshots." })}
            />
          ) : null}
        </ul>
      )}
      <Button size="xs" variant="outline" disabled={state.phase === "loading"} onClick={check}>
        Check again
      </Button>
    </div>
  );
}

/** One system permission: a tick once allowed, otherwise the way to allow it. */
function ComputerUsePermissionRow({
  name,
  granted,
  note,
  onAllow,
}: {
  readonly name: string;
  /** Null when this window cannot tell, as for a remote machine's Screen Recording. */
  readonly granted: boolean | null;
  readonly note?: string;
  readonly onAllow?: () => void;
}) {
  return (
    <li className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-0.5">
      <span className="flex min-w-0 items-center gap-1.5">
        {granted ? (
          <CheckIcon aria-hidden className="size-3.5 shrink-0 text-success" />
        ) : (
          <CircleAlertIcon aria-hidden className="size-3.5 shrink-0" />
        )}
        <span className="font-medium text-foreground">{name}</span>
        {granted ? <span className="sr-only">Allowed</span> : null}
        {!granted && note ? <span className="min-w-0 text-pretty">{note}</span> : null}
      </span>
      {granted !== true && onAllow ? (
        <Button size="xs" onClick={onAllow}>
          Allow in System Settings
        </Button>
      ) : null}
    </li>
  );
}

type ActivityState =
  | { readonly phase: "loading" }
  | { readonly phase: "ready"; readonly entries: ReadonlyArray<ComputerUseActivityEntry> }
  | { readonly phase: "error"; readonly message: string };

function ComputerUseActivityRow({
  environmentId,
  entry,
}: {
  readonly environmentId: EnvironmentId;
  readonly entry: ComputerUseActivityEntry;
}) {
  const threadRef = scopeThreadRef(environmentId, entry.threadId);
  const title = useThreadShell(threadRef)?.title;
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
      <span className="w-16 shrink-0 text-muted-foreground">
        {formatRelativeTimeLabel(entry.at, mSource)}
      </span>
      <span className="font-mono text-foreground">{entry.command}</span>
      <span className={entry.outcome === "ok" ? "text-muted-foreground" : "font-mono"}>
        {entry.outcome}
      </span>
      {entry.tookFocus ? <span className="text-muted-foreground">took focus</span> : null}
      {title ? <span className="min-w-0 truncate text-muted-foreground">{title}</span> : null}
    </li>
  );
}

/**
 * The last computer use requests the selected environment handled. Fetched
 * when this mounts (the disclosure opens) and on "Refresh"; never polled.
 * Entries name the command and outcome only, so there is nothing typed or
 * targeted to show.
 */
function ComputerUseActivityList({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const getActivity = useAtomCommand(serverEnvironment.getComputerUseActivity, {
    reportFailure: false,
  });
  const [state, setState] = useState<ActivityState>({ phase: "loading" });
  const latestRequest = useRef(0);

  const fetchActivity = useStableCallback(async (targetEnvironmentId: EnvironmentId) => {
    const request = ++latestRequest.current;
    const result = await getActivity({ environmentId: targetEnvironmentId, input: {} });
    if (request !== latestRequest.current) return;
    if (result._tag === "Success") {
      setState({ phase: "ready", entries: result.value.entries });
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    const cause = squashAtomCommandFailure(result);
    setState({
      phase: "error",
      message:
        cause instanceof Error && cause.message
          ? cause.message
          : "Couldn't load recent computer actions.",
    });
  });

  useEffect(() => {
    void fetchActivity(environmentId);
    return () => {
      latestRequest.current++;
    };
  }, [environmentId, fetchActivity]);

  const refresh = () => {
    setState({ phase: "loading" });
    void fetchActivity(environmentId);
  };

  return (
    <div className="space-y-1 pb-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">
          Newest first. Typed text and targets are never recorded.
        </span>
        <Button size="xs" variant="outline" disabled={state.phase === "loading"} onClick={refresh}>
          Refresh
        </Button>
      </div>
      {state.phase === "loading" ? (
        <p className="py-1.5 text-muted-foreground">Loading…</p>
      ) : state.phase === "error" ? (
        <p className="py-1.5 text-muted-foreground">{state.message}</p>
      ) : state.entries.length === 0 ? (
        <p className="py-1.5 text-muted-foreground">{COMPUTER_USE_ACTIVITY_EMPTY}</p>
      ) : (
        <ul className="divide-y divide-border/50">
          {state.entries.map((entry, index) => (
            <ComputerUseActivityRow
              // Entries have no id, and the list is replaced whole on refresh.
              // oxlint-disable-next-line react/no-array-index-key
              key={`${entry.at}:${index}`}
              environmentId={environmentId}
              entry={entry}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** A settings row whose body stays out of the page, and out of the network, until opened. */
function ComputerUseDisclosure({
  searchId,
  children,
}: {
  readonly searchId: "computer-use-activity" | "computer-use-getting-started";
  readonly children: ReactNode;
}) {
  const searchableSetting = useSearchableSetting();
  const [open, setOpen] = useState(false);
  return (
    <SettingsRow
      {...searchableSetting(searchId)}
      control={
        <Button size="xs" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide" : "Show"}
        </Button>
      }
    >
      {open ? children : null}
    </SettingsRow>
  );
}

function ComputerUseScreenSetting() {
  const searchableSetting = useSearchableSetting();
  const screen = useScopedSettings((settings) => settings.computerUseScreen);
  const mixed = useScopedSettingsMixed(SCREEN_SETTING_KEYS);
  const updateSettings = useUpdateScopedSettings();
  const defaultScreen = DEFAULT_SERVER_SETTINGS.computerUseScreen;

  return (
    <SettingsRow
      {...searchableSetting("computer-use-screen")}
      serverScoped
      settingKeys={SCREEN_SETTING_KEYS}
      mixed={mixed}
      description={COMPUTER_USE_SCREEN_DESCRIPTION}
      resetAction={
        screen !== defaultScreen || mixed ? (
          <SettingResetButton
            ariaLabel="Reset show on screen to default"
            onClick={() => updateSettings({ computerUseScreen: defaultScreen })}
          />
        ) : null
      }
      control={
        <Select
          value={mixed ? null : screen}
          onValueChange={(value) => {
            const next = COMPUTER_USE_SCREENS.find((candidate) => candidate === value);
            if (next) updateSettings({ computerUseScreen: next });
          }}
        >
          <SelectTrigger size="sm" className="w-full sm:w-48" aria-label="Show on screen">
            <SelectValue>
              {(value: string | null) =>
                COMPUTER_USE_SCREENS.find((candidate) => candidate === value)
                  ? COMPUTER_USE_SCREEN_LABELS[value as ComputerUseScreen]
                  : "Mixed"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {COMPUTER_USE_SCREENS.map((candidate) => (
              <SelectItem hideIndicator key={candidate} value={candidate}>
                {COMPUTER_USE_SCREEN_LABELS[candidate]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}

function ComputerUseApprovalsSetting() {
  const searchableSetting = useSearchableSetting();
  const approvals = useScopedSettings((settings) => settings.computerUseApprovals);
  const mixed = useScopedSettingsMixed(APPROVALS_SETTING_KEYS);
  const updateSettings = useUpdateScopedSettings();
  const defaultApprovals = DEFAULT_SERVER_SETTINGS.computerUseApprovals;

  return (
    <SettingsRow
      {...searchableSetting("computer-use-approvals")}
      serverScoped
      settingKeys={APPROVALS_SETTING_KEYS}
      mixed={mixed}
      description={describeComputerUseApprovals(approvals)}
      resetAction={
        approvals !== defaultApprovals || mixed ? (
          <SettingResetButton
            ariaLabel="Reset ask before computer input to default"
            onClick={() => updateSettings({ computerUseApprovals: defaultApprovals })}
          />
        ) : null
      }
      control={
        <Select
          value={mixed ? null : approvals}
          onValueChange={(value) => {
            const next = COMPUTER_USE_APPROVALS.find((candidate) => candidate === value);
            if (next) updateSettings({ computerUseApprovals: next });
          }}
        >
          <SelectTrigger
            size="sm"
            className="w-full sm:w-48"
            aria-label="Ask before computer input"
          >
            <SelectValue>
              {(value: string | null) =>
                COMPUTER_USE_APPROVALS.find((candidate) => candidate === value)
                  ? COMPUTER_USE_APPROVALS_LABELS[value as ComputerUseApprovals]
                  : "Mixed"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {COMPUTER_USE_APPROVALS.map((candidate) => (
              <SelectItem hideIndicator key={candidate} value={candidate}>
                {COMPUTER_USE_APPROVALS_LABELS[candidate]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}

/** The pictures on the level tiles. Drawn in `currentColor`, matching the Connect device tiles. */
function LevelArt({
  mode,
  ...props
}: SVGProps<SVGSVGElement> & { readonly mode: ComputerUseMode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 74 56"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="14" y="6" width="46" height="30" rx="3.5" />
      <path d="M6 42h62l-4 6H10z" fill="currentColor" stroke="none" opacity={0.9} />
      {mode === "off" ? (
        <path d="M31 15l12 12m0-12L31 27" />
      ) : (
        <g transform={mode === "control" ? "translate(-6 -2)" : undefined}>
          <path d="M27 21c3-4.500 6.300-6.500 10-6.500s7 2 10 6.500c-3 4.500-6.300 6.500-10 6.500s-7-2-10-6.500z" />
          <circle cx="37" cy="21" r="2.200" fill="currentColor" stroke="none" />
        </g>
      )}
      {mode === "control" ? (
        <path d="M44 19l3.500 12 2.300-4.600 4.700-1.900z" fill="currentColor" strokeWidth={1.4} />
      ) : null}
    </svg>
  );
}

/** Folds the choices most people never change; `targetIds` lets a search jump open it. */
function ComputerUseMore({
  startsOpen,
  targetIds,
  children,
}: {
  readonly startsOpen: boolean;
  readonly targetIds: ReadonlyArray<string>;
  readonly children: ReactNode;
}) {
  const [toggled, setToggled] = useState<boolean | null>(null);
  const searchTargetId = useSettingsSearchTargetId();
  const [seenSearchTargetId, setSeenSearchTargetId] = useState<string | null>(null);
  if (seenSearchTargetId !== searchTargetId) {
    setSeenSearchTargetId(searchTargetId);
    if (searchTargetId !== null && targetIds.includes(searchTargetId)) setToggled(true);
  }
  const open = toggled ?? startsOpen;

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        className="group flex min-h-10 w-full cursor-pointer items-center gap-1.5 rounded-b-xl px-3 text-left text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-expanded:rounded-none sm:px-4"
        onClick={() => setToggled(!open)}
      >
        <ChevronRightIcon
          aria-hidden
          className="size-3.5 shrink-0 transition-transform duration-150 group-aria-expanded:rotate-90 motion-reduce:transition-none"
        />
        More
      </button>
      {open ? (
        <div className="border-t border-border/50 *:not-first:border-t *:not-first:border-border/50 [&_[data-slot=settings-row]]:rounded-none">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function ComputerUseSetting() {
  const searchableSetting = useSearchableSetting();
  const { environment } = useSettingsScope();
  const mode = useScopedSettings((settings) => settings.computerUse);
  const approvals = useScopedSettings((settings) => settings.computerUseApprovals);
  const screen = useScopedSettings((settings) => settings.computerUseScreen);
  const mixed = useScopedSettingsMixed(SETTING_KEYS);
  const moreMixed = useScopedSettingsMixed(MORE_SETTING_KEYS);
  const updateSettings = useUpdateScopedSettings();
  const defaultMode = DEFAULT_SERVER_SETTINGS.computerUse;
  // An administrator's lock, a read-only connection or a project scope: the tiles show but can't act.
  const { reason: lockReason } = useSettingsControlLock({
    serverScoped: true,
    settingKeys: SETTING_KEYS,
  });
  // Only a switch from Off asks macOS for access, not every visit to this page.
  const [justTurnedOn, setJustTurnedOn] = useState(false);

  return (
    <>
      <SettingsRow
        {...searchableSetting("computer-use")}
        title="What agents can do"
        serverScoped
        settingKeys={SETTING_KEYS}
        mixed={mixed}
        resetAction={
          mode !== defaultMode || mixed ? (
            <SettingResetButton
              ariaLabel="Reset computer use to default"
              onClick={() => updateSettings({ computerUse: defaultMode })}
            />
          ) : null
        }
      >
        <div className="space-y-2.5 pt-2.5 pb-2">
          <div
            role="radiogroup"
            aria-label="What agents can do"
            className="grid grid-cols-3 gap-2 sm:gap-2.5"
          >
            {COMPUTER_USE_MODES.map((candidate) => {
              const selected = !mixed && candidate === mode;
              return (
                <button
                  key={candidate}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={lockReason !== undefined}
                  className={cn(
                    "group flex cursor-pointer flex-col items-center gap-2 rounded-xl border bg-card px-2 pt-4 pb-3 text-center text-sm font-semibold outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-60",
                    selected
                      ? "border-primary bg-primary/8"
                      : "enabled:hover:border-primary enabled:hover:bg-primary/8",
                  )}
                  onClick={() => {
                    if (selected) return;
                    setJustTurnedOn(mode === "off" && candidate !== "off");
                    updateSettings({ computerUse: candidate });
                  }}
                >
                  <LevelArt
                    mode={candidate}
                    className={cn(
                      "h-12 w-16 shrink-0 transition-colors sm:h-14 sm:w-[4.625rem]",
                      selected
                        ? "text-primary"
                        : "text-muted-foreground group-enabled:group-hover:text-primary",
                    )}
                  />
                  <span className="text-balance">{COMPUTER_USE_MODE_LABELS[candidate]}</span>
                </button>
              );
            })}
          </div>
          <p className="text-pretty text-xs text-muted-foreground">
            {mixed ? COMPUTER_USE_MIXED_SUMMARY : COMPUTER_USE_MODE_SUMMARIES[mode]}
          </p>
          {lockReason !== undefined ? (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {lockReason}
            </p>
          ) : null}
          {mode !== "off" && environment ? (
            <ComputerUsePermissions
              key={`${environment.environmentId}:${mode}`}
              environmentId={environment.environmentId}
              askForAccess={justTurnedOn}
            />
          ) : null}
        </div>
      </SettingsRow>
      <ComputerUseMore
        startsOpen={computerUseMoreStartsOpen({
          mode,
          approvals,
          screen,
          defaults: {
            approvals: DEFAULT_SERVER_SETTINGS.computerUseApprovals,
            screen: DEFAULT_SERVER_SETTINGS.computerUseScreen,
          },
          mixed: moreMixed,
        })}
        targetIds={[
          searchableSetting("computer-use-approvals").id,
          searchableSetting("computer-use-screen").id,
          searchableSetting("computer-use-activity").id,
          searchableSetting("computer-use-getting-started").id,
        ]}
      >
        {showsComputerUseApprovals(mode) ? <ComputerUseApprovalsSetting /> : null}
        {showsComputerUseApprovals(mode) ? <ComputerUseScreenSetting /> : null}
        {environment ? (
          <ComputerUseDisclosure searchId="computer-use-activity">
            <ComputerUseActivityList
              key={environment.environmentId}
              environmentId={environment.environmentId}
            />
          </ComputerUseDisclosure>
        ) : null}
        <ComputerUseDisclosure searchId="computer-use-getting-started">
          <ol className="list-decimal space-y-1.5 pb-2 ps-4 text-xs text-muted-foreground">
            {COMPUTER_USE_GETTING_STARTED_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </ComputerUseDisclosure>
      </ComputerUseMore>
    </>
  );
}
