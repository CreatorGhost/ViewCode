import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "../../providerInstances";

vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => async () => ({}) }));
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
});
