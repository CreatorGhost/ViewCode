import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import { pickAccountSwitch } from "./accountAutoSwitch.ts";

const NOW = Date.parse("2026-12-09T12:00:00.000Z");
const fresh = "2026-12-09T11:59:00.000Z";
const stale = "2026-12-09T11:00:00.000Z";

function account(
  id: string,
  usedPercent: number | null,
  overrides: Partial<Record<string, unknown>> = {},
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(id),
    driver: "claudeAgent",
    enabled: true,
    displayName: id,
    models: [{ slug: "sonnet" }, { slug: "opus" }],
    ...(usedPercent === null
      ? {}
      : {
          usageLimits: {
            checkedAt: fresh,
            windows: [
              { id: "five_hour", kind: "session", label: "5-hour", usedPercent },
              { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: usedPercent / 2 },
            ],
          },
        }),
    ...overrides,
  } as unknown as ServerProvider;
}

const selection = { instanceId: ProviderInstanceId.make("work"), model: "sonnet" };
const pick = (
  providers: ReadonlyArray<ServerProvider>,
  outOfUsage = false,
  thresholdPercent = 90,
) => pickAccountSwitch({ providers, selection, thresholdPercent, outOfUsage, nowMs: NOW });

describe("pickAccountSwitch", () => {
  it("moves to the account with the most usage left once the threshold is reached", () => {
    const picked = pick([account("work", 92), account("personal", 60), account("spare", 20)]);
    expect(picked?.to.instanceId).toBe("spare");
    expect(picked?.selection).toEqual({ instanceId: "spare", model: "sonnet" });
    expect(picked?.fromUsedPercent).toBe(92);
  });

  it("stays put below the threshold", () => {
    expect(pick([account("work", 70), account("personal", 5)])).toBeNull();
  });

  it("moves below the threshold when the limit already stopped the turn", () => {
    expect(pick([account("work", 40), account("personal", 5)], true)?.to.instanceId).toBe(
      "personal",
    );
  });

  it("never moves to an account that is itself at the threshold", () => {
    expect(pick([account("work", 95), account("personal", 91)])).toBeNull();
  });

  it("skips accounts with no recent reading, another provider, or without the model", () => {
    expect(
      pick([
        account("work", 95),
        account("unread", null),
        account("old", 1, {
          usageLimits: {
            checkedAt: stale,
            windows: [{ id: "five_hour", kind: "session", label: "5-hour", usedPercent: 1 }],
          },
        }),
        account("codex", 1, { driver: "codex" }),
        account("haiku-only", 1, { models: [{ slug: "haiku" }] }),
        account("off", 1, { enabled: false }),
        account("down", 1, { availability: "unavailable" }),
        account("blocked", 1, { disabledByAdmin: true }),
      ]),
    ).toBeNull();
  });

  it("counts only the windows that apply to the thread's model", () => {
    const opusOnlyFull = account("personal", 10, {
      usageLimits: {
        checkedAt: fresh,
        windows: [
          { id: "five_hour", kind: "session", label: "5-hour", usedPercent: 10 },
          { id: "opus", kind: "weekly", label: "Opus", usedPercent: 100, modelIds: ["opus"] },
        ],
      },
    });
    expect(pick([account("work", 95), opusOnlyFull])?.to.instanceId).toBe("personal");
  });
});
