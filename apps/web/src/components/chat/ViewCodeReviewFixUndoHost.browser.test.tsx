import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Option from "effect/Option";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "@t3tools/client-runtime/state/threads";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";
import { act, render } from "../../../test/render";
import { makeThread, rolledBackThread, threadRef, threadKey } from "./reviewFixUndo.test-fixtures";

const controls = vi.hoisted(() => ({
  canOperate: true,
  capable: true,
  focused: true,
  rootCheckout: false,
  sharedCheckout: false,
  command: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("../../state/entities", () => ({
  useQuietThreadProjection: () => {
    const projection = makeThread();
    return {
      projection: controls.rootCheckout
        ? { ...projection, thread: { ...projection.thread, worktreePath: null } }
        : projection,
    };
  },
  useServerConfigs: () =>
    new Map([
      [
        threadRef.environmentId,
        { environment: { capabilities: { reviewFixUndo: controls.capable } } },
      ],
    ]),
}));
vi.mock("../../state/viewcodeThreadShells", () => ({
  useQuietAllThreadShells: () =>
    controls.sharedCheckout
      ? [
          {
            environmentId: threadRef.environmentId,
            id: "other-thread",
            worktreePath: makeThread().thread.worktreePath,
            deletedAt: null,
          },
        ]
      : [],
}));
vi.mock(import("../../state/session"), async (original) => ({
  ...(await original()),
  useEnvironmentScope: () => controls.canOperate,
}));
vi.mock("../../splitView/SplitPaneContext", () => ({
  useSplitPaneFocused: () => controls.focused,
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => controls.command }));
vi.mock("../ui/toast", () => ({
  toastManager: { add: (value: unknown) => controls.toast(value) },
}));
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentThreadDetails } from "../../state/threads";
import { useComposerDraftStore } from "../../composerDraftStore";
import { REVIEW_FIX_UNDO_OPEN_EVENT } from "./ReviewFixUndoDialog";
import {
  ViewCodeReviewFixUndoHost,
  ViewCodeReviewFixUndoButton,
} from "./ViewCodeReviewFixUndoHost";

let state: ReturnType<typeof stateAtom>;
function stateAtom() {
  return Atom.make({ ...EMPTY_ENVIRONMENT_THREAD_STATE, data: Option.some(makeThread()) });
}
function content() {
  return (
    <ViewCodeReviewFixUndoHost threadRef={threadRef}>
      <ViewCodeReviewFixUndoButton runOrdinal={1} disabled={false} />
      <ViewCodeReviewFixUndoButton runOrdinal={2} disabled={false} />
    </ViewCodeReviewFixUndoHost>
  );
}
const button = (name: string) => page.getByRole("button", { name, exact: true });
const dialogs = () => page.getByRole("alertdialog").elements();
function rollback() {
  appAtomRegistry.set(state, {
    ...EMPTY_ENVIRONMENT_THREAD_STATE,
    data: Option.some(rolledBackThread()),
  });
}
const openFromPalette = () =>
  act(() => window.dispatchEvent(new Event(REVIEW_FIX_UNDO_OPEN_EVENT)));
// The mocked modules and stores are shared by the whole file; each test resets them and the
// returned handle restores the spy and the send lock when the test ends.
function setup(): Disposable {
  controls.canOperate = true;
  controls.capable = true;
  controls.focused = true;
  controls.rootCheckout = false;
  controls.sharedCheckout = false;
  controls.command.mockReset();
  controls.toast.mockReset();
  state = stateAtom();
  const spy = vi.spyOn(environmentThreadDetails, "stateAtom").mockReturnValue(state);
  useComposerDraftStore.setState({ rewindingThreadKeys: new Set() });
  return {
    [Symbol.dispose]() {
      spy.mockRestore();
      useComposerDraftStore.setState({ rewindingThreadKeys: new Set() });
    },
  };
}

it("confirms the native fix rollback and keeps sending locked until its projection arrives", async () => {
  using _setup = setup();
  let accepted = () => {};
  const dispatched = new Promise<void>((resolve) => {
    accepted = resolve;
  });
  controls.command.mockImplementation(async () => {
    accepted();
    return AsyncResult.success({ turnCount: 0, undoneTurns: 1 });
  });
  await using _screen = await render(content());
  expect(button("Undo review fixes").elements()).toHaveLength(1);
  await button("Undo review fixes").click();
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  await button("Undo fixes").click();
  await act(() => dispatched);
  expect(controls.command.mock.calls[0]?.[0]).toMatchObject({
    environmentId: threadRef.environmentId,
    input: { threadId: threadRef.threadId, commandId: expect.any(String) },
  });
  expect(useComposerDraftStore.getState().rewindingThreadKeys.has(threadKey)).toBe(true);
  await expect.element(button("Undoing...")).toBeDisabled();
  await act(() => rollback());
  await expect.poll(dialogs).toHaveLength(0);
  expect(useComposerDraftStore.getState().rewindingThreadKeys.has(threadKey)).toBe(false);
});

it("keeps a failed rollback visible and releases the send lock", async () => {
  using _setup = setup();
  controls.command.mockRejectedValue(new Error("Checkpoint unavailable"));
  await using _screen = await render(content());
  await button("Undo review fixes").click();
  await button("Undo fixes").click();
  await vi.waitFor(() =>
    expect(controls.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Could not undo the review fixes",
        description: "Checkpoint unavailable",
      }),
    ),
  );
  expect(dialogs()).toHaveLength(1);
  expect(useComposerDraftStore.getState().rewindingThreadKeys.has(threadKey)).toBe(false);
});

it("routes the existing window action only to the focused permitted pane", async () => {
  using _setup = setup();
  controls.focused = false;
  await using screen = await render(content());
  await openFromPalette();
  expect(dialogs()).toHaveLength(0);
  controls.focused = true;
  await screen.rerender(content());
  await openFromPalette();
  await expect.poll(dialogs).toHaveLength(1);
});

it.each(["permission", "capability"])("hides undo when the server lacks %s", async (reason) => {
  using _setup = setup();
  if (reason === "permission") controls.canOperate = false;
  else controls.capable = false;
  await using screen = await render(content());
  expect(screen.getByRole("button").elements()).toHaveLength(0);
  await openFromPalette();
  expect(dialogs()).toHaveLength(0);
  expect(controls.command).not.toHaveBeenCalled();
});

it.each(["root", "shared"])(
  "explains %s checkout admission without submitting an unsafe undo",
  async (mode) => {
    using _setup = setup();
    controls.rootCheckout = mode === "root";
    controls.sharedCheckout = mode === "shared";
    await using _screen = await render(content());
    await button("Undo review fixes").click();
    await expect.element(button("Undo fixes")).toBeDisabled();
    await expect
      .element(page.getByRole("alertdialog").getByText(/exclusive worktree/))
      .toBeVisible();
    await act(() => (button("Undo fixes").element() as HTMLButtonElement).click());
    expect(controls.command).not.toHaveBeenCalled();
    expect(useComposerDraftStore.getState().rewindingThreadKeys.size).toBe(0);
  },
);
