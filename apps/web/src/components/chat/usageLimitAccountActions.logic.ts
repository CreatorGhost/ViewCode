import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isAdminBlockedProvider } from "@t3tools/shared/viewcodeProviderPolicy";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { type AccountChoice, otherAccountChoices } from "./accountSwitchChoices";

export interface UsageLimitAccountOptions {
  /** The account that hit its limit; null when the thread's provider is gone or blocked. */
  readonly limited: ProviderInstanceEntry | null;
  /** Accounts worth switching to, best first, in the usage popover's own order. */
  readonly choices: ReadonlyArray<AccountChoice>;
}

/**
 * ViewCode: what the usage-limit banner can offer. The usage popover's ranking, minus accounts
 * that are out of usage themselves. A provider the administrator blocked offers nothing.
 */
export function usageLimitAccountOptions(input: {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly limitedInstanceId: ProviderInstanceId | null;
  readonly model: string | null;
  readonly blockedDrivers: ReadonlyArray<string>;
}): UsageLimitAccountOptions {
  const allowed = (entry: ProviderInstanceEntry) =>
    !isAdminBlockedProvider(
      { driver: entry.driverKind, config: { agentId: entry.acpRegistryAgentId } },
      input.blockedDrivers,
    );
  const limited = input.entries.find((entry) => entry.instanceId === input.limitedInstanceId);
  if (limited === undefined || !allowed(limited)) return { limited: null, choices: [] };
  return {
    limited,
    choices:
      input.model === null
        ? []
        : otherAccountChoices(input.entries, limited, input.model).filter(
            (choice) =>
              allowed(choice.entry) && (choice.usedPercent === null || choice.usedPercent < 100),
          ),
  };
}

/** Whole percent of usage left, or null when the account reports none. */
export function percentLeft(choice: AccountChoice): number | null {
  return choice.usedPercent === null
    ? null
    : Math.max(0, Math.min(100, Math.round(100 - choice.usedPercent)));
}
