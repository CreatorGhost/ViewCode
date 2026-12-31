import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { EditorId } from "@t3tools/contracts/editor";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useState } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { act, render as renderUi } from "../../../test/render";
import { OwnerWindowContext } from "../../lib/ownerWindow";
import type { RemoteOpenState } from "../../remoteOpen";

const state = vi.hoisted(() => ({
  allowed: new Set<string>(),
  remote: { mode: "local-exec" } as RemoteOpenState,
  run: vi.fn(),
  openUrl: vi.fn(),
  setPreferred: vi.fn(),
  markHintSeen: vi.fn(),
  listeners: new Set<() => void>(),
}));

vi.mock(import("../../state/session"), async (importOriginal) => {
  const { useSyncExternalStore } = await import("react");
  const readEnvironmentScope = (environmentId: string, scope: string) =>
    scope === AuthOrchestrationOperateScope && state.allowed.has(environmentId);
  return {
    ...(await importOriginal()),
    readEnvironmentScope: readEnvironmentScope as never,
    useEnvironmentScope: ((environmentId: string, scope: string) =>
      useSyncExternalStore(
        (listener) => {
          state.listeners.add(listener);
          return () => state.listeners.delete(listener);
        },
        () => readEnvironmentScope(environmentId, scope),
      )) as never,
  };
});
vi.mock(import("../../state/use-atom-command"), async (importOriginal) => ({
  ...(await importOriginal()),
  useAtomCommand: (() => state.run) as never,
}));
vi.mock(import("../../connection/catalog"), async (importOriginal) => {
  const { Atom } = await import("effect/reactivity");
  const actual = await importOriginal();
  const catalogValueAtom = Atom.make({
    isReady: true,
    entries: new Map([[EnvironmentId.make("selected"), { target: { label: "Test host" } }]]),
  });
  return {
    ...actual,
    environmentCatalog: {
      ...actual.environmentCatalog,
      catalogValueAtom: catalogValueAtom as never,
    },
  };
});
vi.mock(import("../../editorPreferences"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    usePreferredEditor: (available: readonly EditorId[]) => {
      const [preferred, setPreferred] = actual.usePreferredEditor(available);
      const recordPreferred: typeof setPreferred = (editor) => {
        state.setPreferred(editor);
        setPreferred(editor);
      };
      return [preferred, recordPreferred] as const;
    },
  };
});
vi.mock(import("../../remoteOpen"), async (importOriginal) => ({
  ...(await importOriginal()),
  useRemoteOpenState: () => state.remote,
  useRemoteCapableEditors: () => editors,
  useRemoteOpenHint: () => [false, state.markHintSeen] as const,
  openRemoteEditorUrl: state.openUrl,
}));

vi.mock(import("../../hooks/useT3ProjectFileScripts"), async (importOriginal) => ({
  ...(await importOriginal()),
  useT3ProjectFileScripts: () => [],
}));

import { OpenInPicker } from "./OpenInPicker";
import { ViewCodeHeaderProjectActions } from "./ViewCodeHeaderProjectActions";
import { MenuItem } from "../ui/menu";
import type { FileManagerAction } from "./OpenInPicker.logic";
import {
  registerOpenFavoriteEditorCommand,
  useOpenFavoriteEditorShortcut,
} from "./OpenInPickerShortcut";

const primary = EnvironmentId.make("primary");
const selected = EnvironmentId.make("selected");
const editors: readonly EditorId[] = ["vscode"];

async function setup() {
  state.allowed.clear();
  state.remote = { mode: "local-exec" };
  state.run.mockReset().mockResolvedValue(AsyncResult.success(undefined));
  state.openUrl.mockReset().mockResolvedValue(true);
  state.setPreferred.mockReset();
  state.markHintSeen.mockReset();
  state.listeners.clear();
  window.localStorage.clear();

  await using stack = new AsyncDisposableStack();
  const _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux");
  stack.use(_platform);
  const _storage = { [Symbol.dispose]: () => window.localStorage.clear() };
  stack.use(_storage);
  // The app registers this command at startup (appInit).
  const _openFavorite = { [Symbol.dispose]: registerOpenFavoriteEditorCommand() };
  stack.use(_openFavorite);
  const screen = stack.use(await renderUi(null));
  async function renderPicker(
    availableEditors: readonly EditorId[] = editors,
    panel = false,
    { openInCwd = "/work/project", fileManagerAction = "open" as FileManagerAction } = {},
  ) {
    await act(async () => {
      for (const listener of state.listeners) listener();
      const node = (
        <OpenInPicker
          environmentId={selected}
          openFavoriteEditorShortcutLabel={null}
          availableEditors={availableEditors}
          openInCwd={openInCwd}
          fileManagerAction={fileManagerAction}
          displayMode={panel ? "panel" : "toolbar"}
          compact={!panel}
        />
      );
      await screen.rerender(node);
    });
  }

  function byLabel(label: string) {
    const element = document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
    expect(element, label).not.toBeNull();
    return element!;
  }

  const primaryButton = () => byLabel("Open file in preferred editor");
  const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];

  async function click(element: HTMLElement) {
    await act(async () => element.click());
  }

  async function pressOpenFavorite(mac = false) {
    const event = new KeyboardEvent("keydown", {
      key: "o",
      ctrlKey: !mac,
      metaKey: mac,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => document.body.dispatchEvent(event));
    return event;
  }

  function FavoriteEditorFallback({ openInCwd = "/work/project" }: { openInCwd?: string }) {
    useOpenFavoriteEditorShortcut({
      enabled: true,
      environmentId: selected,
      keybindings: DEFAULT_RESOLVED_KEYBINDINGS,
      availableEditors: editors,
      openInCwd,
    });
    return null;
  }

  const environment = stack.move();
  return {
    screen,
    renderPicker,
    byLabel,
    primaryButton,
    menuItems,
    click,
    pressOpenFavorite,
    FavoriteEditorFallback,
    [Symbol.asyncDispose]: () => environment.disposeAsync(),
  };
}

describe("host editor access", () => {
  it("uses the selected grant for both the button and a retained shortcut", async () => {
    await using fixture = await setup();
    const { renderPicker, byLabel, primaryButton, click, pressOpenFavorite } = fixture;
    state.allowed.add(selected);
    await renderPicker();
    // Revoke without rerendering to exercise execution-time grant checks.
    state.allowed.delete(selected);
    state.allowed.add(primary);
    await click(primaryButton());
    // The shortcut is consumed and opens nothing once the grant is gone.
    expect((await pressOpenFavorite()).defaultPrevented).toBe(true);
    expect(state.run).not.toHaveBeenCalled();
    expect(state.setPreferred).not.toHaveBeenCalled();

    await renderPicker();
    expect(primaryButton().disabled).toBe(true);
    expect(byLabel("Choose editor").disabled).toBe(true);
    expect((await pressOpenFavorite()).defaultPrevented).toBe(false);
  });
});

function ExtraDialogAction({ closeMenu }: { closeMenu: () => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <MenuItem
        onClick={() => {
          setEditing(true);
          closeMenu();
        }}
      >
        Edit script draft
      </MenuItem>
      {editing
        ? createPortal(
            <dialog open>
              <input aria-label="Script draft" defaultValue="Unsaved command" />
            </dialog>,
            document.body,
          )
        : null}
    </>
  );
}

it("retains a project editor dialog when its compact parent menu closes", async () => {
  await using fixture = await setup();
  const { screen, byLabel, click, menuItems } = fixture;
  state.allowed.add(selected);
  await act(async () =>
    screen.rerender(
      <OpenInPicker
        environmentId={selected}
        openFavoriteEditorShortcutLabel={null}
        availableEditors={editors}
        openInCwd="/work/project"
        compact
        menuLabel="Project actions"
        additionalMenuItems={(closeMenu) => <ExtraDialogAction closeMenu={closeMenu} />}
      />,
    ),
  );
  await click(byLabel("Project actions"));
  await click(menuItems().find((item) => item.textContent?.includes("Edit script draft"))!);
  await vi.waitFor(() =>
    expect(document.querySelector('[role="menu"]:not([data-closed])')).toBeNull(),
  );
  const draft = document.querySelector<HTMLInputElement>('[aria-label="Script draft"]');
  expect(draft?.value).toBe("Unsaved command");
  draft!.value = "Keep this draft";
  await click(byLabel("Project actions"));
  expect(document.querySelector<HTMLInputElement>('[aria-label="Script draft"]')?.value).toBe(
    "Keep this draft",
  );
  expect(state.run).not.toHaveBeenCalled();
});

function ProjectMenuFixture({
  locked = false,
  onOpenThreadDetails,
}: {
  locked?: boolean;
  onOpenThreadDetails?: () => void;
}) {
  const [environmentId, setEnvironmentId] = useState(selected);
  return (
    <ViewCodeHeaderProjectActions
      projectCwd="/work/project"
      {...(onOpenThreadDetails ? { onOpenThreadDetails } : {})}
      openIn={{
        environmentId,
        openFavoriteEditorShortcutLabel: null,
        availableEditors: editors,
        openInCwd: "/work/project",
      }}
      environment={{
        environmentId,
        envLocked: locked,
        onEnvironmentChange: setEnvironmentId,
        availableEnvironments: [
          {
            environmentId: selected,
            projectId: null,
            label: "Selected host",
            isPrimary: false,
            machine: "server",
          },
          {
            environmentId: primary,
            projectId: null,
            label: "Other host",
            isPrimary: true,
            machine: "desktop",
          },
        ],
      }}
      scripts={{
        environmentId,
        scripts: [],
        preferredScriptId: null,
        onRunScript: vi.fn(),
        onAddScript: vi.fn(),
        onUpdateScript: vi.fn(),
        onDeleteScript: vi.fn(),
      }}
      git={{
        gitCwd: null,
        activeThreadRef: { environmentId, threadId: ThreadId.make("header-fixture") },
      }}
    />
  );
}

it("keeps environment choice reachable with shortcuts hidden and the host editor denied", async () => {
  await using fixture = await setup();
  const { screen, byLabel, primaryButton, click, menuItems } = fixture;
  await act(async () => screen.rerender(<ProjectMenuFixture />));
  expect(primaryButton().disabled).toBe(true);
  expect(byLabel("Project actions").disabled).toBe(false);
  await click(byLabel("Project actions"));
  expect(menuItems().some((item) => item.textContent?.includes("Run script"))).toBe(false);
  await click(menuItems().find((item) => item.textContent?.includes("Run on Selected host"))!);
  const other = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find((item) =>
    item.textContent?.includes("Other host"),
  );
  expect(other).toBeDefined();
  await click(other!);
  await click(byLabel("Project actions"));
  expect(menuItems().some((item) => item.textContent?.includes("Run on Other host"))).toBe(true);
  expect(primaryButton().disabled).toBe(true);
  expect(state.run).not.toHaveBeenCalled();
});

it("keeps a locked environment fixed while its editor menu remains available", async () => {
  await using fixture = await setup();
  const { screen, byLabel, click, menuItems } = fixture;
  await act(async () => screen.rerender(<ProjectMenuFixture locked />));
  await click(byLabel("Project actions"));
  const environment = menuItems().find((item) =>
    item.textContent?.includes("Run on Selected host"),
  )!;
  expect(environment.getAttribute("aria-disabled")).toBe("true");
  await click(environment);
  expect(document.querySelectorAll('[role="menuitemradio"]')).toHaveLength(0);
  expect(state.run).not.toHaveBeenCalled();
});

it.each([true, false])(
  "opens project actions with a native pointer click and retains its actions (host grant=%s)",
  async (hasHostGrant) => {
    await using fixture = await setup();
    const { screen, byLabel, menuItems } = fixture;
    if (hasHostGrant) state.allowed.add(selected);
    const onOpenThreadDetails = vi.fn();
    await act(async () =>
      screen.rerender(<ProjectMenuFixture onOpenThreadDetails={onOpenThreadDetails} />),
    );
    const trigger = page.getByRole("button", { name: "Project actions", exact: true });
    expect(byLabel("Project actions").getAttribute("aria-expanded")).toBe("false");

    await userEvent.click(trigger);
    // Base UI opens pointer menus on the next animation frame, after focus settles.
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    await expect.element(page.getByRole("menu")).toBeVisible();
    expect(menuItems().some((item) => item.textContent?.includes("Run on Selected host"))).toBe(
      true,
    );
    await userEvent.click(page.getByRole("menuitem", { name: "Thread details", exact: true }));
    expect(onOpenThreadDetails).toHaveBeenCalledOnce();
    expect(byLabel("Project actions").getAttribute("aria-expanded")).toBe("false");

    await userEvent.click(trigger);
    // Base UI opens pointer menus on the next animation frame, after focus settles.
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    await expect.element(page.getByRole("menu")).toBeVisible();
    expect(menuItems().some((item) => item.textContent?.includes("Run on Selected host"))).toBe(
      true,
    );
    expect(state.run).not.toHaveBeenCalled();
    expect(state.openUrl).not.toHaveBeenCalled();
  },
);
describe("previewed file targets", () => {
  it("opens a file whose name ends in a number as an exact path", async () => {
    await using fixture = await setup();
    const {
      screen,
      renderPicker,
      primaryButton,
      click,
      pressOpenFavorite,
      FavoriteEditorFallback,
    } = fixture;
    state.allowed.add(selected);
    const exact = {
      environmentId: selected,
      input: { cwd: "/work/report.txt:12", editor: "vscode", position: {} },
    };

    await renderPicker(editors, false, { openInCwd: "/work/report.txt:12" });
    await click(primaryButton());
    expect(state.run).toHaveBeenLastCalledWith(exact);

    state.run.mockClear();
    await act(async () =>
      screen.rerender(<FavoriteEditorFallback openInCwd="/work/report.txt:12" />),
    );
    await pressOpenFavorite();
    expect(state.run).toHaveBeenLastCalledWith(exact);
  });
});

describe("thread pop-out windows", () => {
  it("opens the pop-out previewed file in capture phase without touching the main window", async () => {
    const popoutWindow = window.open("about:blank", "", "popup");
    expect(popoutWindow).not.toBeNull();
    using _closePopout = { [Symbol.dispose]: () => popoutWindow!.close() };
    await using fixture = await setup();
    const { screen, pressOpenFavorite, FavoriteEditorFallback } = fixture;
    state.allowed.add(selected);
    const popoutDocument = popoutWindow!.document;
    // Matches threadPopoutStore's makeNodesWithThisDocument shim for portaled pop-out content.
    Object.defineProperties(popoutDocument, {
      createElement: { value: document.createElement.bind(document) },
      createElementNS: { value: document.createElementNS.bind(document) },
      createTextNode: { value: document.createTextNode.bind(document) },
      createComment: { value: document.createComment.bind(document) },
      createDocumentFragment: { value: document.createDocumentFragment.bind(document) },
    });
    const popoutHost = document.createElement("div");
    popoutDocument.body.appendChild(popoutHost);
    const terminalLike = document.createElement("div");
    terminalLike.tabIndex = 0;
    terminalLike.addEventListener("keydown", (event) => event.stopPropagation());
    popoutDocument.body.appendChild(terminalLike);

    using _popoutCommand = {
      [Symbol.dispose]: registerOpenFavoriteEditorCommand(popoutWindow!),
    };
    await act(async () => {
      for (const listener of state.listeners) listener();
      await screen.rerender(
        <>
          <OpenInPicker
            environmentId={selected}
            openFavoriteEditorShortcutLabel={null}
            availableEditors={editors}
            openInCwd="/work/main-project"
            displayMode="toolbar"
            compact
          />
          {createPortal(
            <OwnerWindowContext value={popoutWindow!}>
              <OpenInPicker
                environmentId={selected}
                openFavoriteEditorShortcutLabel={null}
                availableEditors={editors}
                openInCwd="/work/popout-file.ts"
                openInCwdIsFile
                displayMode="toolbar"
                compact
              />
              <FavoriteEditorFallback openInCwd="/work/popout-workspace" />
            </OwnerWindowContext>,
            popoutHost,
          )}
        </>,
      );
    });

    const PopoutKeyboardEvent = (popoutWindow as typeof window).KeyboardEvent;
    const pressInPopout = async (target: EventTarget) => {
      const event = new PopoutKeyboardEvent("keydown", {
        key: "o",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => target.dispatchEvent(event));
      return event;
    };

    const bodyEvent = await pressInPopout(popoutDocument.body);
    expect(bodyEvent.defaultPrevented).toBe(true);
    expect(state.run).toHaveBeenCalledTimes(1);
    expect(state.run).toHaveBeenLastCalledWith({
      environmentId: selected,
      input: { cwd: "/work/popout-file.ts", editor: "vscode", position: {} },
    });

    state.run.mockClear();
    const terminalEvent = await pressInPopout(terminalLike);
    expect(terminalEvent.defaultPrevented).toBe(true);
    expect(state.run).toHaveBeenCalledTimes(1);
    expect(state.run).toHaveBeenLastCalledWith({
      environmentId: selected,
      input: { cwd: "/work/popout-file.ts", editor: "vscode", position: {} },
    });

    state.run.mockClear();
    const mainEvent = await pressOpenFavorite();
    expect(mainEvent.defaultPrevented).toBe(true);
    expect(state.run).toHaveBeenCalledTimes(1);
    expect(state.run).toHaveBeenLastCalledWith({
      environmentId: selected,
      input: { cwd: "/work/main-project", editor: "vscode", position: {} },
    });
  });
});
