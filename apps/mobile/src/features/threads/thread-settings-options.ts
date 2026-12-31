import {
  managedRuntimeModeDenial,
  providerRuntimeModeLimitMessage,
} from "@t3tools/client-runtime/contract-labels";
import type { ManagedPolicySummary } from "@t3tools/contracts/managedPolicy";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import {
  type ProviderRuntimeModeLimit,
  type ProviderRuntimeModeLimits,
  providerRuntimeModeLimit,
} from "@t3tools/contracts/server";
import { mSource, msg } from "gt-react-native";
import {
  isReasoningSelect,
  selectableProviderOptionChoices,
} from "@t3tools/client-runtime/model-traits";
import { normalizeEffortChoices } from "@t3tools/shared/effortLevels";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import { type MessageResolver, m } from "../../i18n/messages";

/**
 * Desktop-oriented effort keywords that don't belong in the phone picker.
 * ultracode is a real option but a workflow trigger, not a reasoning level. A
 * value set elsewhere still displays, it just isn't offered.
 */
const HIDDEN_EFFORT_OPTION_IDS: ReadonlySet<string> = new Set(["ultracode"]);

export const RUNTIME_MODE_CHOICES: ReadonlyArray<{
  readonly mode: RuntimeMode;
  readonly label: string;
  readonly description: string;
}> = [
  {
    mode: "approval-required",
    label: msg("Ask me first"),
    description: msg("Ask before commands and file changes."),
  },
  {
    mode: "auto-accept-edits",
    label: msg("Edit freely"),
    description: msg("Auto-approve edits, ask before other actions."),
  },
  {
    mode: "auto",
    label: msg("Ask when unsure"),
    description: msg("Supported providers approve routine actions; others still ask."),
  },
  {
    mode: "full-access",
    label: msg("Never ask"),
    description: msg("Allow commands and edits without prompts."),
  },
];

/**
 * A runtime mode's description for the selected model's provider: the
 * provider's own reason replaces it when that mode does less there.
 */
export function describeRuntimeMode(
  mode: RuntimeMode,
  provider: ProviderRuntimeModeLimits | null | undefined,
  resolve: MessageResolver = m,
): string | undefined {
  const choice = RUNTIME_MODE_CHOICES.find((candidate) => candidate.mode === mode);
  return (
    providerRuntimeModeLimit(provider, mode) ?? (choice ? resolve(choice.description) : undefined)
  );
}

export function runtimeModeChoicesForSupportedModes(
  supportedRuntimeModes: ReadonlyArray<RuntimeMode> | undefined,
) {
  return supportedRuntimeModes && supportedRuntimeModes.length > 0
    ? RUNTIME_MODE_CHOICES.filter((choice) => supportedRuntimeModes.includes(choice.mode))
    : RUNTIME_MODE_CHOICES;
}

export type RuntimeModeChoice = (typeof RUNTIME_MODE_CHOICES)[number] & {
  /** Set when a managed policy caps modes below this one, or the provider cannot run it here. */
  readonly disabledReason?: string;
};

/**
 * Marks modes above a managed runtime ceiling. A control acting on several environments is
 * managed when any of them is, so the first target that refuses a mode supplies its reason.
 */
export function withManagedRuntimeModeLimits(
  choices: ReadonlyArray<RuntimeModeChoice>,
  policies: ReadonlyArray<ManagedPolicySummary | undefined>,
  resolve: MessageResolver = mSource,
): ReadonlyArray<RuntimeModeChoice> {
  return choices.map((choice) => {
    const reason = policies
      .map((policy) => managedRuntimeModeDenial(policy, choice.mode, resolve))
      .find((denial) => denial !== undefined);
    return reason === undefined ? choice : { ...choice, disabledReason: reason };
  });
}

/**
 * Marks modes the provider cannot run in the thread's folder. They stay listed, and a thread
 * already in one keeps it, with the reason in place of the description.
 */
export function withProviderRuntimeModeLimits(
  choices: ReadonlyArray<RuntimeModeChoice>,
  limits: ReadonlyArray<ProviderRuntimeModeLimit> | undefined,
  resolve: MessageResolver = mSource,
): ReadonlyArray<RuntimeModeChoice> {
  if (limits === undefined || limits.length === 0) return choices;
  return choices.map((choice) => {
    if (choice.disabledReason !== undefined) return choice;
    const reason = providerRuntimeModeLimitMessage(limits, choice.mode, resolve);
    return reason === undefined ? choice : { ...choice, disabledReason: reason };
  });
}

/**
 * A new thread's mode: the draft's choice unless the managed ceiling refuses it, then the
 * default, which the server already reads back at or below the ceiling.
 */
export function resolveNewThreadRuntimeMode(
  draftMode: RuntimeMode | undefined,
  defaultMode: RuntimeMode,
  policy: ManagedPolicySummary | undefined,
): RuntimeMode {
  return draftMode !== undefined && managedRuntimeModeDenial(policy, draftMode) === undefined
    ? draftMode
    : defaultMode;
}

export function compatibleRuntimeModeForChoices(
  runtimeMode: RuntimeMode,
  choices: ReadonlyArray<{ readonly mode: RuntimeMode }>,
): RuntimeMode {
  return choices.some((choice) => choice.mode === runtimeMode)
    ? runtimeMode
    : (choices[0]?.mode ?? runtimeMode);
}

export function selectableChoices(
  descriptor: Extract<ProviderOptionDescriptor, { type: "select" }>,
) {
  const choices = selectableProviderOptionChoices(descriptor).filter(
    (option) => !HIDDEN_EFFORT_OPTION_IDS.has(option.id),
  );
  // Effort levels read lowest first under the same names as the desktop slider.
  return isReasoningSelect(descriptor) ? normalizeEffortChoices(choices) : choices;
}
