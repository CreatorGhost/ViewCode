import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { type ServerProvider, isProviderAvailable } from "@t3tools/contracts/server";

import { freshUsageWindows } from "./usageResetTime.ts";

/**
 * How much of an account's usage is spent for one model: the fullest of its
 * recent windows (5-hour, weekly) that apply to that model. Null when the
 * account has no recent reading, so an account is never chosen blind.
 */
function usedPercentFor(
  provider: Pick<ServerProvider, "usageLimits">,
  model: string,
  nowMs: number,
): number | null {
  const usage = provider.usageLimits;
  if (usage === undefined || freshUsageWindows(usage, nowMs).length === 0) return null;
  const windows = usage.windows.filter(
    (window) => window.modelIds === undefined || window.modelIds.includes(model),
  );
  if (windows.length === 0) return null;
  return Math.max(...windows.map((window) => window.usedPercent));
}

export interface AccountSwitch {
  readonly selection: ModelSelection;
  readonly from: ServerProvider;
  readonly to: ServerProvider;
  /** How full the account being left was, when it reported it. */
  readonly fromUsedPercent: number | null;
}

/**
 * Another instance of the same provider with the same model and the most usage
 * left below the threshold. Unless the limit already stopped the turn, the
 * current account must itself be at the threshold. Instances keep separate
 * config directories, so leaving one never touches its sign-in.
 */
export function pickAccountSwitch(input: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly selection: ModelSelection;
  readonly thresholdPercent: number;
  readonly outOfUsage: boolean;
  readonly nowMs: number;
}): AccountSwitch | null {
  const { providers, selection, thresholdPercent, nowMs } = input;
  const from = providers.find((provider) => provider.instanceId === selection.instanceId);
  if (!from) return null;
  const fromUsedPercent = usedPercentFor(from, selection.model, nowMs);
  if (!input.outOfUsage && (fromUsedPercent === null || fromUsedPercent < thresholdPercent)) {
    return null;
  }
  let best: { readonly provider: ServerProvider; readonly used: number } | null = null;
  for (const provider of providers) {
    if (
      provider.instanceId === from.instanceId ||
      provider.driver !== from.driver ||
      !provider.enabled ||
      provider.disabledByAdmin === true ||
      !isProviderAvailable(provider) ||
      !provider.models.some((model) => model.slug === selection.model)
    ) {
      continue;
    }
    const used = usedPercentFor(provider, selection.model, nowMs);
    if (used === null || used >= thresholdPercent) continue;
    if (best === null || used < best.used) best = { provider, used };
  }
  if (best === null) return null;
  return {
    selection: { ...selection, instanceId: best.provider.instanceId },
    from,
    to: best.provider,
    fromUsedPercent,
  };
}

/** Whether another instance of the same provider exists, so a usage refresh can matter. */
export function hasSiblingAccount(
  providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "driver" | "enabled">>,
  instanceId: string,
): boolean {
  const current = providers.find((provider) => provider.instanceId === instanceId);
  return (
    current !== undefined &&
    providers.some(
      (provider) =>
        provider.instanceId !== instanceId &&
        provider.driver === current.driver &&
        provider.enabled,
    )
  );
}
