import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ComputerUseStatus } from "@t3tools/contracts/computerUse";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { act, type ReactNode } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  environmentId: "computer-env-a",
  status: vi.fn(),
  activity: vi.fn(),
  trust: vi.fn(),
  lockReason: undefined as string | undefined,
  update: vi.fn(),
  openSettings: vi.fn(async () => true),
}));
vi.mock("~/state/entities", () => ({ useThreadShell: () => null }));
vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => "computer-env-a" }));
vi.mock("~/state/server", () => ({
  serverEnvironment: { getComputerUseStatus: "status", getComputerUseActivity: "activity" },
}));
vi.mock("~/state/use-atom-command", () => ({
  useAtomCommand: (command: string) => (input: unknown) =>
    (command === "status" ? mocks.status : mocks.activity)(input),
}));
vi.mock("./SettingsScopeContext", () => ({
  useSettingsScope: () => ({ environment: { environmentId: mocks.environmentId } }),
}));
vi.mock("./useScopedSettings", () => ({
  useScopedSettings: (select: (settings: typeof DEFAULT_SERVER_SETTINGS) => unknown) =>
    select({ ...DEFAULT_SERVER_SETTINGS, computerUse: "control" }),
  useScopedSettingsMixed: () => false,
  useUpdateScopedSettings: () => mocks.update,
}));
vi.mock("./settingsSearch", () => ({ useSearchableSetting: () => () => ({}) }));
vi.mock("./settingsLayout", () => ({
  SettingsRow: ({
    status,
    control,
    settingKeys,
    children,
  }: {
    status?: ReactNode;
    control?: ReactNode;
    settingKeys?: unknown;
    children?: ReactNode;
  }) => (
    <section>
      {status}
      {settingKeys ? null : control}
      {children}
    </section>
  ),
  SettingResetButton: () => null,
  useSettingsControlLock: () => ({ reason: mocks.lockReason }),
  useSettingsSearchTargetId: () => null,
}));
vi.mock("../ui/toast", () => ({ toastManager: { add: vi.fn() } }));

import { Button } from "../ui/button";
import { ComputerUseSetting } from "./ComputerUseSetting";

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const statusValue = (reason?: string): ComputerUseStatus => ({
  mode: "control",
  platform: "darwin",
  driverAvailable: reason === undefined,
  accessibility: "granted",
  ...(reason ? { reason } : {}),
});
const success = <Value,>(value: Value) => ({ _tag: "Success" as const, value });
let renderer: ReactTestRenderer;
function mount() {
  act(() => {
    renderer = create(<ComputerUseSetting />);
  });
}
function click(label: string) {
  const button = renderer.root.findAllByType(Button).find((node) => node.props.children === label);
  expect(button).toBeDefined();
  act(() => button!.props.onClick?.());
}
const tiles = () => renderer.root.findAllByProps({ role: "radio" });
/** Recent actions and the approval choices sit behind More. */
function openMore() {
  act(() => renderer.root.findByProps({ "aria-expanded": false, type: "button" }).props.onClick());
}
function visibleText() {
  return JSON.stringify(renderer.toJSON());
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.environmentId = "computer-env-a";
  mocks.status.mockReset();
  mocks.activity.mockReset();
  mocks.trust.mockReset();
  mocks.openSettings.mockClear();
  mocks.trust.mockResolvedValue(true);
  mocks.lockReason = undefined;
  mocks.update.mockClear();
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    desktopBridge: {
      getClientPlatform: () => "darwin",
      openSystemSettings: mocks.openSettings,
      // The race tests below queue answers for Accessibility only.
      checkSystemPermission: (pane: string) =>
        pane === "accessibility" ? mocks.trust() : Promise.resolve(true),
    },
  });
});
afterEach(() => {
  act(() => renderer?.unmount());
  vi.unstubAllGlobals();
});

it("loads status once and refreshes explicitly despite changing command callback identities", async () => {
  const first = deferred<ReturnType<typeof success<ComputerUseStatus>>>();
  const second = deferred<ReturnType<typeof success<ComputerUseStatus>>>();
  mocks.status.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  mount();
  expect(mocks.status).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve(success(statusValue())));
  expect(visibleText()).toContain("Allowed");
  expect(mocks.status).toHaveBeenCalledTimes(1);
  await act(async () => click("Check again"));
  expect(mocks.status).toHaveBeenCalledTimes(2);
  await act(async () => second.resolve(success(statusValue("Driver stopped"))));
  expect(visibleText()).toContain("Driver stopped");
  expect(mocks.status.mock.calls.map(([input]) => input.environmentId)).toEqual([
    EnvironmentId.make("computer-env-a"),
    EnvironmentId.make("computer-env-a"),
  ]);
});

it("ignores an old environment's deferred status after selection changes", async () => {
  const first = deferred<ReturnType<typeof success<ComputerUseStatus>>>();
  const second = deferred<ReturnType<typeof success<ComputerUseStatus>>>();
  mocks.status.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  mount();
  mocks.environmentId = "computer-env-b";
  act(() => renderer.update(<ComputerUseSetting />));
  expect(mocks.status.mock.calls.map(([input]) => input.environmentId)).toEqual([
    "computer-env-a",
    "computer-env-b",
  ]);
  await act(async () => second.resolve(success(statusValue("Selected environment"))));
  await act(async () => first.resolve(success(statusValue("Stale environment"))));
  expect(visibleText()).toContain("Selected environment");
  expect(visibleText()).not.toContain("Stale environment");
});

it("keeps a newer trust result when the initial macOS permission request completes later", async () => {
  const initialTrust = deferred<boolean>();
  const checkedTrust = deferred<boolean>();
  mocks.trust.mockReturnValueOnce(initialTrust.promise).mockReturnValueOnce(checkedTrust.promise);
  mocks.status.mockResolvedValue(success(statusValue("Driver stopped")));
  mount();
  await act(async () => {});
  click("Check again");
  await act(async () => checkedTrust.resolve(true));
  await act(async () => initialTrust.resolve(false));
  expect(visibleText()).toContain("Driver stopped");
  expect(visibleText()).not.toContain("Turn on ViewCode");
  expect(mocks.openSettings).not.toHaveBeenCalled();
  expect(mocks.status).toHaveBeenCalledTimes(2);
});

it("keeps activity lazy and does not refetch when its response updates the display", async () => {
  mocks.status.mockResolvedValue(success(statusValue()));
  const activity = deferred<ReturnType<typeof success<{ entries: [] }>>>();
  mocks.activity.mockReturnValue(activity.promise);
  mount();
  await act(async () => {});
  expect(mocks.activity).not.toHaveBeenCalled();
  openMore();
  click("Show");
  expect(mocks.activity).toHaveBeenCalledOnce();
  await act(async () => activity.resolve(success({ entries: [] })));
  expect(mocks.activity).toHaveBeenCalledOnce();
  expect(visibleText()).toContain("No computer actions");
});

it("sets the level from a picture tile and keeps the other choices behind More", async () => {
  mocks.status.mockResolvedValue(success(statusValue()));
  mount();
  await act(async () => {});
  expect(tiles().map((tile) => tile.props["aria-checked"])).toEqual([false, false, true]);
  expect(visibleText()).not.toContain("Getting started");
  expect(renderer.root.findAllByType(Button).map((node) => node.props.children)).not.toContain(
    "Show",
  );
  act(() => tiles()[1]!.props.onClick());
  expect(mocks.update).toHaveBeenCalledWith({ computerUse: "observe" });
});

it("shows a missing macOS permission as one row that opens its System Settings pane", async () => {
  mocks.trust.mockResolvedValue(false);
  mocks.status.mockResolvedValue(success({ ...statusValue(), accessibility: "denied" as const }));
  mount();
  await act(async () => {});
  expect(visibleText()).not.toContain("Privacy & Security");
  click("Allow in System Settings");
  expect(mocks.openSettings).toHaveBeenCalledWith("accessibility");
});

it("disables the tiles and says why when the setting is locked", async () => {
  mocks.lockReason = "Managed by Acme.";
  mocks.status.mockResolvedValue(success(statusValue()));
  mount();
  await act(async () => {});
  expect(tiles().every((tile) => tile.props.disabled === true)).toBe(true);
  expect(visibleText()).toContain("Managed by Acme.");
});
