import { EnvironmentId, RunId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { ComposerBannerStack } from "./ComposerBannerStack";
import { UsageLimitAccountActions, withUsageLimitAccountActions } from "./UsageLimitAccountActions";
import { useUsageLimitRecoveryBannerItem } from "./UsageLimitRecoveryBanner";

function account(id: string, name: string, usedPercent: number): ServerProvider {
  const now = "2026-12-09T12:00:00.000Z";
  return {
    instanceId: ProviderInstanceId.make(id),
    driver: ProviderDriverKind.make("claudeAgent"),
    displayName: name,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated", label: "Claude Max" },
    checkedAt: now,
    models: [{ slug: "sonnet", name: "Sonnet", isCustom: false, capabilities: null }],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt: now,
      windows: [{ id: "five_hour", kind: "session", label: "5-hour", usedPercent }],
    },
  } as unknown as ServerProvider;
}

function Banner(props: {
  accounts: ReadonlyArray<ServerProvider>;
  selected?: string;
  onUseAccount: (instanceId: ProviderInstanceId) => void;
  onChange: () => Promise<void>;
}) {
  const item = useUsageLimitRecoveryBannerItem({
    runId: RunId.make("run-1"),
    errorCode: null,
    resetAt: "2099-01-01T12:00:00.000Z",
    isRetry: false,
    stoppedAt: "2026-12-09T12:00:00.000Z",
    settled: false,
    requestPending: false,
    snoozedUntil: null,
    recovery: null,
    timestampFormat: "12-hour",
    onChange: props.onChange,
  });
  const accountActions = (
    <UsageLimitAccountActions
      environmentId={EnvironmentId.make("environment-local")}
      entries={deriveProviderInstanceEntries(props.accounts)}
      limitedInstanceId={ProviderInstanceId.make("claudeWork")}
      selectedInstanceId={ProviderInstanceId.make(props.selected ?? "claudeWork")}
      model="sonnet"
      onUseAccount={props.onUseAccount}
    />
  );
  return item === null ? null : (
    <ComposerBannerStack items={[withUsageLimitAccountActions(item, accountActions)]} detached />
  );
}

describe("usage limit banner", () => {
  it("continues on the account with the most usage left, or waits for the reset", async () => {
    const onUseAccount = vi.fn();
    const onChange = vi.fn(async () => {});
    const accounts = [
      account("claudeWork", "Work", 100),
      account("claudePersonal", "Personal", 38),
      account("claudeSpare", "Spare", 70),
      account("claudeSpent", "Spent", 100),
    ];
    await using screen = await render(
      <div style={{ padding: 40, width: 900 }}>
        <Banner accounts={accounts} onUseAccount={onUseAccount} onChange={onChange} />
      </div>,
      { router: false },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Continue with Personal (62% left)" }),
    );
    expect(onUseAccount).toHaveBeenCalledWith("claudePersonal");

    await userEvent.click(screen.getByRole("button", { name: "Other accounts" }));
    await expect.element(page.getByRole("menuitem", { name: "Spare (30% left)" })).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: /Spent/ })).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("menuitem", { name: "Spare (30% left)" }));
    expect(onUseAccount).toHaveBeenLastCalledWith("claudeSpare");

    await userEvent.click(screen.getByRole("button", { name: /^Wait until / }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ autoResume: true }));
    await expect.element(screen.getByRole("button", { name: "Snooze until reset" })).toBeVisible();
  });
});
