import type { ProviderInstanceEntry } from "../../providerInstances";

export interface AccountChoice {
  readonly entry: ProviderInstanceEntry;
  /** The fullest usage window that applies to the model, or null when the account reports none. */
  readonly usedPercent: number | null;
}

/**
 * ViewCode: the other accounts of the lead's provider that can run `model` now,
 * the one with the most usage left first. Picking one moves the thread there on
 * its next message; the server hands the conversation over.
 */
export function otherAccountChoices(
  entries: ReadonlyArray<ProviderInstanceEntry>,
  lead: ProviderInstanceEntry,
  model: string,
): ReadonlyArray<AccountChoice> {
  return entries
    .filter(
      (entry) =>
        entry.instanceId !== lead.instanceId &&
        entry.driverKind === lead.driverKind &&
        entry.enabled &&
        entry.isAvailable &&
        entry.models.some((candidate) => candidate.slug === model),
    )
    .map((entry) => {
      const usage = entry.snapshot.usageLimits;
      const windows =
        usage === undefined || usage.unavailable !== undefined
          ? []
          : usage.windows.filter(
              (window) => window.modelIds === undefined || window.modelIds.includes(model),
            );
      return {
        entry,
        usedPercent:
          windows.length === 0 ? null : Math.max(...windows.map((window) => window.usedPercent)),
      };
    })
    .toSorted((left, right) => {
      if (left.usedPercent === null) return right.usedPercent === null ? 0 : 1;
      if (right.usedPercent === null) return -1;
      return left.usedPercent - right.usedPercent;
    });
}
