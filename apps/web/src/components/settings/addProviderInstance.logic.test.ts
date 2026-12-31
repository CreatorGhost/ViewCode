import { expect, it } from "vite-plus/test";

import { hasOtherAccountConfig, newAccountNeedsOwnHome } from "./addProviderInstance.logic";

const needs = (driver: string, config?: Record<string, unknown>, kind = "provider") =>
  newAccountNeedsOwnHome({ kind, driver, config, homeLocked: false });

it("gives a Claude or Codex account added without a folder its own login", () => {
  expect(needs("claudeAgent")).toBe(true);
  expect(needs("codex", { homePath: "  " })).toBe(true);
  expect(needs("claudeAgent", { binaryPath: "/opt/claude" })).toBe(true);
});

it("keeps the folder the user or a policy chose, and leaves other providers alone", () => {
  expect(needs("claudeAgent", { homePath: "~/.claude_work" })).toBe(false);
  expect(needs("codex", { shadowHomePath: "~/.codex_work" })).toBe(false);
  expect(needs("cursor")).toBe(false);
  expect(needs("acpRegistry", undefined, "agent")).toBe(false);
  expect(
    newAccountNeedsOwnHome({ kind: "provider", driver: "codex", config: {}, homeLocked: true }),
  ).toBe(false);
});

it("notices settings typed under More besides the folder", () => {
  expect(hasOtherAccountConfig(undefined)).toBe(false);
  expect(hasOtherAccountConfig({ homePath: "", launchArgs: [] })).toBe(false);
  expect(hasOtherAccountConfig({ binaryPath: "/opt/claude" })).toBe(true);
});
