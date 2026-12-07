import { expect, it, vi } from "vite-plus/test";

import { act, render, type Screen } from "../../../test/render";

vi.mock(import("~/hooks/useSettings"), async (original) => ({
  ...(await original()),
  useEnvironmentIdentificationMode: () => "none" as const,
}));

import { ComposerPrimaryActions } from "./ComposerPrimaryActions";
import { composerAvailabilityDisabledReason } from "./composerAvailability";

const available = {
  projectSelectionRequired: false,
  noProviderAvailable: false,
  providerCatalogPending: false,
};
const cases = [
  {
    name: "providers disabled",
    gates: { ...available, noProviderAvailable: true },
    label: "Select an enabled provider to send a message",
  },
  {
    name: "project required",
    gates: { ...available, projectSelectionRequired: true },
    label: "Choose a project to send a message",
  },
  {
    name: "provider catalog loading",
    gates: { ...available, noProviderAvailable: true, providerCatalogPending: true },
    label: "Loading providers",
  },
];
const layoutCases = [true, false].flatMap((compact) =>
  cases.map((input) => ({ ...input, compact })),
);

function view(
  input: {
    compact: boolean;
    gates: typeof available;
    disconnected?: boolean;
    pending?: boolean;
  },
  onSubmit: () => void,
) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <ComposerPrimaryActions
        compact={input.compact}
        canOperateThread
        pendingAction={
          input.pending
            ? {
                questionIndex: 0,
                isLastQuestion: true,
                canAdvance: true,
                isResponding: false,
                isComplete: true,
              }
            : null
        }
        isRunning={false}
        canInterrupt={false}
        isSendBusy={false}
        sendDisabledReason={null}
        isEnvironmentUnavailable={input.disconnected ?? false}
        availabilityDisabledReason={composerAvailabilityDisabledReason(input.gates)}
        isPreparingWorktree={false}
        hasSendableContent
        onPreviousPendingQuestion={() => {}}
        onInterrupt={() => {}}
      />
    </form>
  );
}

const submitButton = (screen: Screen) =>
  screen.container.querySelector<HTMLButtonElement>('button[type="submit"]')!;

it.each(layoutCases)(
  "keeps sending blocked with a truthful connected status: $name (compact=$compact)",
  async ({ compact, gates, label }) => {
    const onSubmit = vi.fn();
    await using screen = await render(view({ compact, gates }, onSubmit));
    const blocked = submitButton(screen);
    expect(blocked.disabled).toBe(true);
    expect(blocked.getAttribute("aria-label")).toBe(label);
    await act(() => blocked.click());
    expect(onSubmit).not.toHaveBeenCalled();

    await screen.rerender(view({ compact, gates: available }, onSubmit));
    const ready = submitButton(screen);
    expect(ready.disabled).toBe(false);
    expect(ready.getAttribute("aria-label")).toBe("Submit message");
    await act(() => ready.click());
    expect(onSubmit).toHaveBeenCalledOnce();
  },
);

it.each(layoutCases)(
  "preserves pending-answer gates: $name (compact=$compact)",
  async ({ compact, gates }) => {
    const onSubmit = vi.fn();
    await using screen = await render(view({ compact, gates, pending: true }, onSubmit));
    const blocked = submitButton(screen);
    expect(blocked.disabled).toBe(true);
    await act(() => blocked.click());
    expect(onSubmit).not.toHaveBeenCalled();

    await screen.rerender(view({ compact, gates: available, pending: true }, onSubmit));
    const ready = submitButton(screen);
    expect(ready.disabled).toBe(false);
    await act(() => ready.click());
    expect(onSubmit).toHaveBeenCalledOnce();
  },
);

it("reports actual disconnection before provider/project requirements and blocks submission", async () => {
  const onSubmit = vi.fn();
  await using screen = await render(
    view(
      {
        compact: false,
        gates: { ...available, noProviderAvailable: true, projectSelectionRequired: true },
        disconnected: true,
      },
      onSubmit,
    ),
  );
  const blocked = submitButton(screen);
  expect(blocked.disabled).toBe(true);
  expect(blocked.getAttribute("aria-label")).toBe("Environment disconnected");
  await act(() => blocked.click());
  expect(onSubmit).not.toHaveBeenCalled();
});
