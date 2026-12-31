import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { percentLeft, usageLimitAccountOptions } from "./usageLimitAccountActions.logic";

function entry(id: string, usedPercent: number | null): ProviderInstanceEntry {
  return {
    instanceId: ProviderInstanceId.make(id),
    driverKind: "claudeAgent",
    displayName: id,
    enabled: true,
    installed: true,
    isAvailable: true,
    isDefault: false,
    status: "ready",
    models: [{ slug: "sonnet" }],
    snapshot: {
      auth: {},
      ...(usedPercent === null
        ? {}
        : {
            usageLimits: {
              checkedAt: "2026-12-09T12:00:00.000Z",
              windows: [{ id: "five_hour", kind: "session", label: "5-hour", usedPercent }],
            },
          }),
    },
  } as unknown as ProviderInstanceEntry;
}

const entries = [entry("work", 100), entry("spent", 100), entry("personal", 38), entry("spare", 5)];
const input = {
  entries,
  limitedInstanceId: ProviderInstanceId.make("work"),
  model: "sonnet",
  blockedDrivers: [],
};

describe("usageLimitAccountOptions", () => {
  it("offers the accounts with usage left, fullest first", () => {
    const { choices } = usageLimitAccountOptions(input);
    expect(choices.map((choice) => [choice.entry.instanceId, percentLeft(choice)])).toEqual([
      ["spare", 95],
      ["personal", 62],
    ]);
  });

  it("offers nothing for a provider the administrator blocked", () => {
    expect(usageLimitAccountOptions({ ...input, blockedDrivers: ["claudeAgent"] })).toEqual({
      limited: null,
      choices: [],
    });
  });
});
