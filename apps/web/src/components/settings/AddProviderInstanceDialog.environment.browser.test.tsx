import type * as Atom from "effect/reactivity/Atom";
import type { AcpRegistrySearchAgent } from "@t3tools/contracts/acpRegistry";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerConfig } from "@t3tools/contracts/server";
import { userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";

const actions = vi.hoisted(() => ({
  policyConfig: null as unknown as Atom.Writable<Pick<
    ServerConfig,
    "adminBlockedProviderDrivers"
  > | null>,
  policyEnvironmentIds: [] as EnvironmentId[],
  toast: vi.fn(),
  onOpenChange: vi.fn(),
  canManageProviders: true,
}));
const settingsHooks = vi.hoisted(() => ({
  read: vi.fn(() => ({ providerInstances: {} })),
  mutate: vi.fn(),
  useMutation: vi.fn(),
  addAccount: vi.fn(),
}));
const preparedAgent = vi.hoisted((): AcpRegistrySearchAgent => ({
  id: "kilo",
  name: "Kilo Code",
  version: "4.2.0",
  description: "Kilo ACP agent",
  authors: ["Kilo"],
  license: "Apache-2.0",
  website: null,
  repository: null,
  icon: "https://cdn.agentclientprotocol.com/registry/v1/latest/kilo.svg",
  distribution: "binary",
  integrity: "sha256",
}));

vi.mock(import("../../state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  actions.policyConfig = Atom.make<Pick<ServerConfig, "adminBlockedProviderDrivers"> | null>({
    adminBlockedProviderDrivers: [],
  }).pipe(Atom.keepAlive);
  return {
    ...actual,
    serverEnvironment: {
      ...actual.serverEnvironment,
      configValueAtom: ((target: EnvironmentId) => {
        actions.policyEnvironmentIds.push(target);
        return actions.policyConfig;
      }) as never,
    },
  };
});
vi.mock(import("@t3tools/client-runtime/state/runtime"), async (original) => ({
  ...(await original()),
  squashAtomCommandFailure: () => new Error("The settings update failed."),
}));
vi.mock(import("../../hooks/useSettings"), async (original) => ({
  ...(await original()),
  useEnvironmentSettings: settingsHooks.read as never,
  usePersistEnvironmentProviderInstanceMutation: settingsHooks.useMutation as never,
}));
// ViewCode: a Claude or Codex account with no folder chosen is added with a home of its own.
vi.mock(import("../../state/use-atom-command"), async (original) => {
  const actual = await original();
  const { serverEnvironment } = await import("../../state/server");
  return {
    ...actual,
    useAtomCommand: ((command: unknown, options: never) =>
      command === serverEnvironment.addProviderAccount
        ? settingsHooks.addAccount
        : actual.useAtomCommand(command as never, options)) as never,
  };
});
vi.mock(import("../../state/session"), async (original) => {
  const hasScope = (environmentId: EnvironmentId, scope: string) =>
    environmentId === "remote-device" && scope === "providers:manage" && actions.canManageProviders;
  return {
    ...(await original()),
    useEnvironmentScope: hasScope as never,
    readEnvironmentScope: hasScope as never,
  };
});
vi.mock(import("../ui/toast"), async (original) => {
  const actual = await original();
  return { ...actual, toastManager: { ...actual.toastManager, add: actions.toast } };
});
vi.mock(import("./AcpRegistrySearchStep"), async (original) => ({
  ...(await original()),
  AcpRegistrySearchStep: ((props: {
    onPrepared: (agent: AcpRegistrySearchAgent) => void;
    onManualConfiguration: () => void;
    onLocalConfiguration: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => props.onPrepared(preparedAgent)}>
        Use Kilo Code
      </button>
      <button type="button" onClick={props.onManualConfiguration}>
        Enter registry agent
      </button>
      <button type="button" onClick={props.onLocalConfiguration}>
        Use local command
      </button>
    </div>
  )) as never,
}));
vi.mock(import("./ProviderWizardAuthenticationStep"), async (original) => ({
  ...(await original()),
  ProviderWizardAuthenticationStep: (props: {
    environmentId: string;
    instanceId: string;
    onFinish: () => void;
  }) => (
    <section aria-label="Sign-in step">
      {props.environmentId}/{props.instanceId}
      <button type="button" onClick={props.onFinish}>
        Finish sign-in
      </button>
    </section>
  ),
}));

import { AddProviderInstanceDialog } from "./AddProviderInstanceDialog";

const remoteEnvironmentId = EnvironmentId.make("remote-device");

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const dialog = () => (
  <AddProviderInstanceDialog
    open
    environmentId={remoteEnvironmentId}
    environmentLabel="Remote device"
    onOpenChange={actions.onOpenChange}
  />
);
function button(label: string) {
  const found = [...document.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label,
  );
  expect(found, `button ${label}`).toBeDefined();
  return found!;
}
const click = (label: string) => act(async () => button(label).click());
const input = (selector: string) => {
  const found = document.querySelector<HTMLInputElement>(selector);
  expect(found, selector).not.toBeNull();
  return found!;
};
async function type(selector: string, value: string) {
  await userEvent.fill(input(selector), value);
  await act(async () => input(selector).blur());
}
const choose = (provider: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLElement>("[data-provider-tile]")]
      .find((tile) => tile.textContent?.startsWith(provider))!
      .click(),
  );
const signInStep = () => document.querySelector('[aria-label="Sign-in step"]');

function setup() {
  actions.canManageProviders = true;
  actions.toast.mockReset();
  actions.onOpenChange.mockReset();
  settingsHooks.read.mockReset().mockReturnValue({ providerInstances: {} });
  settingsHooks.mutate.mockReset().mockResolvedValue({ _tag: "Success", value: {} });
  settingsHooks.useMutation.mockReset().mockReturnValue(settingsHooks.mutate);
  settingsHooks.addAccount.mockReset().mockImplementation(async ({ input }) => ({
    _tag: "Success",
    value: { instanceId: input.instanceId, homePath: `/state/accounts/${input.instanceId}` },
  }));
}

describe("AddProviderInstanceDialog environment routing", () => {
  it("chooses an unused identity for another account without replacing configured instances", async () => {
    setup();
    settingsHooks.read.mockReturnValue({
      providerInstances: { codex_2: { driver: "codex", enabled: false } },
    });
    await using _screen = await render(dialog());
    await choose("Codex");
    await click("Add account");
    // Saved as a plain instance it had no folder, and so signed in as the first Codex account.
    expect(settingsHooks.addAccount).toHaveBeenCalledWith({
      environmentId: remoteEnvironmentId,
      input: { driver: "codex", instanceId: "codex_3", displayName: "Codex 3" },
    });
    expect(settingsHooks.mutate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(signInStep()?.textContent).toContain("remote-device/codex_3"));
  });

  it("opens at a preselected provider, with its name shown and More closed", async () => {
    setup();
    await using _screen = await render(
      <AddProviderInstanceDialog
        open
        environmentId={remoteEnvironmentId}
        environmentLabel="Remote device"
        initialProvider={ProviderDriverKind.make("claudeAgent")}
        onOpenChange={actions.onOpenChange}
      />,
    );
    expect(document.querySelector("[data-provider-tile]")).toBeNull();
    expect(button("More").getAttribute("aria-expanded")).toBe("false");
    expect(input("#add-provider-label").closest("[hidden]")).toBeNull();
    expect(input("#add-provider-label").value).toBe("Claude 2");
    await click("Back");
    expect(document.querySelector("[data-provider-tile]")).not.toBeNull();
  });

  // regression: #2813 the wizard advanced past an invalid instance id
  it("opens More on an invalid ID, then keeps a failed save open with its reason", async () => {
    setup();
    settingsHooks.addAccount.mockResolvedValueOnce({ _tag: "Failure" });
    await using _screen = await render(dialog());
    await choose("Claude");
    await click("More");
    await type("#add-provider-instance-id", "1 bad id");
    await click("More");
    await click("Add account");
    expect(settingsHooks.addAccount).not.toHaveBeenCalled();
    expect(button("More").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(input("#add-provider-instance-id"));

    await type("#add-provider-instance-id", "claude_work");
    await userEvent.fill(input("#add-provider-claudeAgent-binaryPath"), "/opt/claude");
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("The settings update failed."),
    );
    expect(settingsHooks.addAccount).toHaveBeenCalledWith({
      environmentId: remoteEnvironmentId,
      input: { driver: "claudeAgent", instanceId: "claude_work", displayName: "Claude 2" },
    });
    expect(settingsHooks.mutate).not.toHaveBeenCalled();
    expect(actions.onOpenChange).not.toHaveBeenCalled();
    expect(actions.toast).not.toHaveBeenCalled();

    await click("Back");
    await choose("Claude");
    expect(input("#add-provider-instance-id").value).toBe("claude_work");

    // The retry adds the account, then saves what was typed under More onto its new folder.
    await click("Add account");
    await vi.waitFor(() =>
      expect(settingsHooks.mutate).toHaveBeenCalledWith({
        operation: "upsert",
        instanceId: "claude_work",
        instance: {
          driver: "claudeAgent",
          enabled: true,
          displayName: "Claude 2",
          config: { binaryPath: "/opt/claude", homePath: "/state/accounts/claude_work" },
        },
      }),
    );
  });

  it("says the account exists when only what was typed under More failed to save", async () => {
    setup();
    settingsHooks.mutate.mockResolvedValue({ _tag: "Failure" });
    await using _screen = await render(dialog());
    await choose("Claude");
    await click("More");
    await userEvent.fill(input("#add-provider-claudeAgent-binaryPath"), "/opt/claude");
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(signInStep()).not.toBeNull());
    expect(actions.toast).toHaveBeenCalledWith({
      type: "error",
      title: "Claude 2 was added, but its extra settings were not saved",
      description: "Edit the account in Settings to set them. The settings update failed.",
    });
  });

  it("awaits an atomic create before closing and retains prepared ACP metadata", async () => {
    setup();
    const mutation = deferred<{ readonly _tag: "Success"; readonly value: unknown }>();
    settingsHooks.mutate.mockReturnValueOnce(mutation.promise);
    await using _screen = await render(dialog());
    await click("Something else");
    await click("Use Kilo Code");

    expect(document.body.textContent).toContain("Version 4.2.0");
    await click("Add account");
    expect(settingsHooks.mutate).toHaveBeenCalledWith({
      operation: "create",
      instanceId: "acpRegistry_kilo_code",
      instance: {
        driver: ProviderDriverKind.make("acpRegistry"),
        enabled: true,
        displayName: "Kilo Code",
        config: {
          agentId: "kilo",
          distribution: "auto",
          registryIconUrl: "https://cdn.agentclientprotocol.com/registry/v1/latest/kilo.svg",
        },
      },
    });
    expect(signInStep()).toBeNull();

    await act(async () => mutation.resolve({ _tag: "Success", value: {} }));
    expect(actions.onOpenChange).not.toHaveBeenCalled();
    expect(signInStep()?.textContent).toContain("remote-device/acpRegistry_kilo_code");
    expect(settingsHooks.mutate).toHaveBeenCalledTimes(1);
    await click("Finish sign-in");
    expect(actions.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("creates a local command in the selected environment without a sign-in step", async () => {
    setup();
    await using _screen = await render(dialog());
    await click("Something else");
    await click("Use local command");
    await type("#add-provider-label", "Deepseek Harness");
    await click("Add account");
    expect(document.body.textContent).toContain("Enter the command that starts the agent.");
    expect(settingsHooks.mutate).not.toHaveBeenCalled();

    await type("#add-provider-command-commandPath", "dsh");
    const commandArgs = ["--profile", "acp", " literal $(value) ; ", ""];
    for (const [index, argument] of commandArgs.entries()) {
      await click("Add argument");
      if (argument) await type(`input[aria-label="Argument ${index + 1}"]`, argument);
    }
    await click("More");
    await click("Add variable");
    await type('input[aria-label="Environment variable name 1"]', "DSH_PROFILE");
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Mark environment variable DSH_PROFILE as sensitive"]',
        )!
        .click(),
    );
    await type('input[aria-label="Environment variable value 1"]', "work");
    await click("Add account");

    expect(settingsHooks.useMutation).toHaveBeenCalledWith(remoteEnvironmentId);
    expect(settingsHooks.mutate).toHaveBeenCalledWith({
      operation: "create",
      instanceId: "acpRegistry_deepseek_harness",
      instance: {
        driver: "acpRegistry",
        enabled: true,
        displayName: "Deepseek Harness",
        config: { source: "local", commandPath: "dsh", commandArgs },
        environment: [
          expect.objectContaining({ name: "DSH_PROFILE", value: "work", sensitive: false }),
        ],
      },
    });
    expect(actions.onOpenChange).toHaveBeenCalledWith(false);
    expect(actions.toast).toHaveBeenCalledWith({
      type: "success",
      title: "Deepseek Harness added",
    });
    expect(signInStep()).toBeNull();
  });
});
