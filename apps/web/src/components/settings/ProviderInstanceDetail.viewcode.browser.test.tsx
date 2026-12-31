import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceConfig,
} from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";
import { act, render } from "../../../test/render";
import { providerClients } from "./providerDriverMeta";
import { ProviderInstanceDetail } from "./ProviderInstanceDetail";
import { ProviderInstanceRow } from "./ProviderInstanceRow";

// Guards what ViewCode adds to upstream's provider page and list row.
const provider = (driver: string, overrides: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: ProviderInstanceId.make(driver),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-31T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
  ...overrides,
});

const detail = (
  driver: string,
  overrides: Partial<ComponentProps<typeof ProviderInstanceDetail>> = {},
) => {
  const kind = ProviderDriverKind.make(driver);
  return (
    <ProviderInstanceDetail
      environmentId={EnvironmentId.make("local")}
      instanceId={ProviderInstanceId.make(driver)}
      instance={{ driver: kind, enabled: true }}
      driverOption={providerClients.get(kind)}
      provider={provider(driver)}
      autoAccentColor={undefined}
      sharesLoginWith={undefined}
      blockedByAdmin={false}
      readOnly={false}
      canWriteSettings
      projectOverride={undefined}
      secretSources={[]}
      account={({ keyRow }) => keyRow}
      codexCliSwitch={{ notice: null, switchBack: null }}
      managedRuntime={null}
      hiddenModels={[]}
      favoriteModels={[]}
      modelOrder={[]}
      isUpdateDispatching={false}
      onUpdate={async () => true}
      onRemove={undefined}
      programActions={[]}
      onRunUpdate={() => {}}
      onAcceptUrlAuth={undefined}
      onHiddenModelsChange={async () => true}
      onFavoriteModelsChange={() => {}}
      onToggleFavorite={() => {}}
      onModelOrderChange={() => {}}
      {...overrides}
    />
  );
};

describe("ViewCode's provider settings", () => {
  it("lists Command Code, Droid and Devin once, with their own icons", async () => {
    for (const [driver, label] of [
      ["commandCode", "Command Code"],
      ["droid", "Droid"],
      ["devin", "Devin"],
    ] as const) {
      expect(
        providerClients.definitions.filter(({ driverKind }) => driverKind === driver),
      ).toHaveLength(1);
      await using screen = await render(detail(driver));
      await expect.element(screen.getByRole("heading", { name: label })).toBeVisible();
      expect(screen.container.querySelector("header svg")).not.toBeNull();
      expect(screen.container.textContent?.includes("Early Access")).toBe(driver === "commandCode");
    }
  });

  it("shows a Droid or Devin key saved before the key had its own row as set", async () => {
    for (const [driver, name, label] of [
      ["droid", "FACTORY_API_KEY", "Factory API key"],
      ["devin", "WINDSURF_API_KEY", "Windsurf API key"],
    ] as const) {
      await using screen = await render(
        detail(driver, {
          instance: {
            driver: ProviderDriverKind.make(driver),
            enabled: true,
            environment: [{ name, value: "", sensitive: true, valueRedacted: true }],
          },
        }),
      );
      await expect.element(screen.getByLabelText(label, { exact: true })).toBeVisible();
      await expect.element(screen.getByRole("button", { name: `Clear ${label}` })).toBeVisible();
      // The key has its own row, so it is not repeated among the other variables.
      expect(screen.container.querySelector(`input[value="${name}"]`)).toBeNull();
    }
  });

  it("keeps a provider off that the organization blocks", async () => {
    await using screen = await render(detail("codex", { blockedByAdmin: true }));
    await expect.element(screen.getByText("Blocked by your organization")).toBeVisible();
    const toggle = screen.getByRole("switch", { name: "Enable Codex" });
    await expect.element(toggle).not.toBeChecked();
    await expect.element(toggle).toHaveAttribute("aria-disabled", "true");
  });

  it("flips the switch on click and takes it back when the save fails", async () => {
    const saved = Promise.withResolvers<boolean>();
    const onUpdate = vi.fn((_next: ProviderInstanceConfig) => saved.promise);
    await using screen = await render(detail("codex", { onUpdate }));
    const toggle = screen.getByRole("switch", { name: "Enable Codex" });
    await toggle.click();
    expect(onUpdate).toHaveBeenCalledOnce();
    await expect.element(toggle).not.toBeChecked();
    await act(async () => saved.resolve(false));
    await expect.element(toggle).toBeChecked();
  });

  it("installs a missing provider the server can install", async () => {
    const onRunUpdate = vi.fn();
    await using screen = await render(
      detail("codex", {
        onRunUpdate,
        provider: provider("codex", {
          installed: false,
          version: null,
          status: "error",
          versionAdvisory: {
            status: "unknown",
            currentVersion: null,
            latestVersion: "1.2.3",
            updateCommand: "npm install -g @openai/codex",
            canUpdate: true,
            checkedAt: null,
            message: null,
          },
        }),
      }),
    );
    await screen.getByRole("button", { name: "Install now" }).click();
    expect(onRunUpdate).toHaveBeenCalledOnce();
  });

  it("offers the logo colors and saves the picked one", async () => {
    const onUpdate = vi.fn(async (_next: ProviderInstanceConfig) => true);
    await using screen = await render(
      detail("claudeAgent", { onUpdate, autoAccentColor: "#d97757" }),
    );
    await expect.element(screen.getByRole("radio", { name: "Logo color #d97757" })).toBeChecked();
    await screen.getByRole("radio", { name: "Logo color #3fb27f" }).click();
    expect(onUpdate.mock.calls[0]![0].accentColor).toBe("#3fb27f");
  });

  it("says which accounts share a login, on the page and in the list", async () => {
    await using screen = await render(
      <>
        {detail("claudeAgent", { sharesLoginWith: ["Work"] })}
        <ProviderInstanceRow
          instance={{ driver: ProviderDriverKind.make("claudeAgent"), enabled: true }}
          provider={provider("claudeAgent")}
          projectOverride={undefined}
          isUpdateDispatching={false}
          autoAccentColor={undefined}
          sharesLoginWith={["Work"]}
          blockedByAdmin={false}
          selected={false}
          onSelect={() => {}}
        />
      </>,
    );
    expect(screen.container.querySelector("[data-shared-login-warning]")?.textContent).toContain(
      "Work",
    );
    await expect
      .element(screen.getByRole("button", { name: /Signed in to the same account as Work/ }))
      .toBeVisible();
  });
});
