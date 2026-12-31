import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "../../providerInstances";

vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => async () => ({}) }));
const access = vi.hoisted(() => ({ canManageProviders: true }));
vi.mock("../../state/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../state/session")>()),
  useEnvironmentScope: () => access.canManageProviders,
}));
import { ComposerUsageLimitsPopover } from "./ComposerUsageLimitsPopover";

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

describe("ComposerUsageLimitsPopover other accounts", () => {
  it("moves the chat to another account in one tap", async () => {
    const onUseAccount = vi.fn();
    const entries = deriveProviderInstanceEntries([
      account("claudeWork", "Work", 93),
      account("claudePersonal", "Personal", 12),
    ]);
    await using screen = await render(
      <div style={{ padding: 320 }}>
        <ComposerUsageLimitsPopover
          environmentId={EnvironmentId.make("environment-local")}
          leadInstanceId={ProviderInstanceId.make("claudeWork")}
          instanceEntries={entries}
          contextWindow={null}
          compactDisabled
          compactDisabledReason={null}
          compacting={false}
          threadKey="thread-1"
          selectedModel="sonnet"
          onUseAccount={onUseAccount}
        />
      </div>,
      { router: false },
    );

    await userEvent.click(screen.getByRole("button", { name: "Session limit 93%" }));
    await expect.element(page.getByText("Other accounts")).toBeVisible();
    await expect.element(page.getByText("In use")).toBeVisible();

    await userEvent.click(page.getByRole("button", { name: "Use Personal for this chat" }));
    expect(onUseAccount).toHaveBeenCalledWith("claudePersonal");
    await expect.element(page.getByText("Other accounts")).not.toBeInTheDocument();
  });

  it("offers to add a second account when there is only one", async () => {
    access.canManageProviders = true;
    await using screen = await renderSingleAccount();

    await userEvent.click(screen.getByRole("button", { name: "Session limit 93%" }));
    await userEvent.click(page.getByRole("button", { name: "Add another Claude account" }));
    await expect.element(page.getByRole("dialog", { name: "Add Claude account" })).toBeVisible();
  });

  it("hides adding an account from a connection that cannot manage providers", async () => {
    access.canManageProviders = false;
    await using screen = await renderSingleAccount();

    await userEvent.click(screen.getByRole("button", { name: "Session limit 93%" }));
    await expect.element(page.getByText("Session limit", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Add another Claude account" }))
      .not.toBeInTheDocument();
  });
});

function renderSingleAccount() {
  return render(
    <div style={{ padding: 320 }}>
      <ComposerUsageLimitsPopover
        environmentId={EnvironmentId.make("environment-local")}
        leadInstanceId={ProviderInstanceId.make("claudeWork")}
        instanceEntries={deriveProviderInstanceEntries([account("claudeWork", "Work", 93)])}
        contextWindow={null}
        compactDisabled
        compactDisabledReason={null}
        compacting={false}
        threadKey="thread-1"
        selectedModel="sonnet"
        onUseAccount={vi.fn()}
      />
    </div>,
    { router: false },
  );
}
