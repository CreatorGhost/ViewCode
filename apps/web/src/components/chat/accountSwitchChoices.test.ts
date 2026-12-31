import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { otherAccountChoices } from "./accountSwitchChoices";

function entry(
  id: string,
  usedPercent: number | null,
  overrides: Partial<ProviderInstanceEntry> = {},
): ProviderInstanceEntry {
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
    ...overrides,
  } as unknown as ProviderInstanceEntry;
}

describe("otherAccountChoices", () => {
  it("offers the lead provider's other accounts that run the model, most usage left first", () => {
    const lead = entry("work", 95);
    const choices = otherAccountChoices(
      [
        lead,
        entry("unread", null),
        entry("personal", 60),
        entry("spare", 10),
        entry("codex", 1, { driverKind: "codex" as never }),
        entry("opus-only", 1, { models: [{ slug: "opus" }] as never }),
        entry("off", 1, { enabled: false }),
        entry("down", 1, { isAvailable: false }),
      ],
      lead,
      "sonnet",
    );
    expect(choices.map((choice) => [choice.entry.instanceId, choice.usedPercent])).toEqual([
      ["spare", 10],
      ["personal", 60],
      ["unread", null],
    ]);
  });
});
