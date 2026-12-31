import type {
  ComputerUseApprovals,
  ComputerUseMode,
  ComputerUseScreen,
  ComputerUseStatus,
} from "@t3tools/contracts/computerUse";

export const COMPUTER_USE_MODES: ReadonlyArray<ComputerUseMode> = ["off", "observe", "control"];

export const COMPUTER_USE_MODE_LABELS: Readonly<Record<ComputerUseMode, string>> = {
  off: "Off",
  observe: "Can look",
  control: "Can look and click",
};

/** The one line under the tiles: what the chosen level allows. */
export const COMPUTER_USE_MODE_SUMMARIES: Readonly<Record<ComputerUseMode, string>> = {
  off: "Agents can't see or touch your apps.",
  observe: "Agents can see your windows and take screenshots.",
  control:
    "Agents can also click and type. Password managers, System Settings and ViewCode stay off limits.",
};

export const COMPUTER_USE_MIXED_SUMMARY =
  "Set differently across the selected environments. Pick one to set them all.";

/** Whether the "More" fold starts open: only when a choice inside it was changed from its default. */
export function computerUseMoreStartsOpen(input: {
  readonly mode: ComputerUseMode;
  readonly approvals: ComputerUseApprovals;
  readonly screen: ComputerUseScreen;
  readonly defaults: {
    readonly approvals: ComputerUseApprovals;
    readonly screen: ComputerUseScreen;
  };
  readonly mixed: boolean;
}): boolean {
  if (!showsComputerUseApprovals(input.mode)) return false;
  return (
    input.mixed ||
    input.approvals !== input.defaults.approvals ||
    input.screen !== input.defaults.screen
  );
}

export const COMPUTER_USE_APPROVALS: ReadonlyArray<ComputerUseApprovals> = [
  "thread",
  "risky",
  "never",
];

export const COMPUTER_USE_APPROVALS_LABELS: Readonly<Record<ComputerUseApprovals, string>> = {
  thread: "Follow thread permissions",
  risky: "Only for risky actions",
  never: "Never",
};

const COMPUTER_USE_APPROVALS_DESCRIPTION =
  "When agents ask before clicking or typing. Blocked apps stay blocked, and input pauses while any approval waits.";

export const COMPUTER_USE_SCREENS: ReadonlyArray<ComputerUseScreen> = ["allow", "ask"];

export const COMPUTER_USE_SCREEN_LABELS: Readonly<Record<ComputerUseScreen, string>> = {
  allow: "Whenever needed",
  ask: "Ask once per task",
};

export const COMPUTER_USE_SCREEN_DESCRIPTION =
  "Whether agents may bring windows to the front for clicks and typing. Ask once per task lets you keep a task in the background, where agents act on controls directly.";

/** Only control mode sends input, so only it has approvals to configure. */
export function showsComputerUseApprovals(mode: ComputerUseMode): boolean {
  return mode === "control";
}

/** The approvals row description; `never` adds the caution that agents stop asking. */
export function describeComputerUseApprovals(approvals: ComputerUseApprovals): string {
  return approvals === "never"
    ? `${COMPUTER_USE_APPROVALS_DESCRIPTION} Agents act without asking.`
    : COMPUTER_USE_APPROVALS_DESCRIPTION;
}

const MACOS_ACCESSIBILITY_GUIDANCE =
  "Grant Accessibility to ViewCode in System Settings → Privacy & Security → Accessibility, then check again.";

/**
 * The status line for what the server's machine can do right now. The server
 * words `reason` for the user, so it wins over the generic fallbacks except
 * where the fix is known and specific.
 */
export function describeComputerUseStatus(status: ComputerUseStatus): {
  readonly ready: boolean;
  readonly message: string;
} {
  if (!status.driverAvailable) {
    return {
      ready: false,
      message:
        status.reason ??
        `Computer use isn't available on this machine's platform (${status.platform}).`,
    };
  }
  switch (status.accessibility) {
    case "granted":
      return {
        ready: true,
        message: "Accessibility granted. Screenshots also need Screen Recording.",
      };
    case "denied":
      return {
        ready: false,
        message:
          status.platform === "darwin"
            ? MACOS_ACCESSIBILITY_GUIDANCE
            : (status.reason ?? "Accessibility access is denied for ViewCode on this machine."),
      };
    case "unknown":
      return {
        ready: false,
        message: status.reason ?? "Couldn't confirm Accessibility access. Check again in a moment.",
      };
  }
}

export const COMPUTER_USE_GETTING_STARTED_STEPS: ReadonlyArray<string> = [
  "Choose Can look to let agents see your apps, or Can look and click to let them operate them too. A change applies to each thread from its next message.",
  "On macOS, allow ViewCode Accessibility, and Screen Recording for screenshots, in System Settings → Privacy & Security. Use Check again afterwards.",
  "Ask an agent in any thread, for example: “Use computer use to open Safari and search for …”.",
];

export const COMPUTER_USE_ACTIVITY_EMPTY = "No computer actions yet.";
