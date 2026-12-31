// ViewCode guard: the dialog says whether it shows what was sent, what is waiting or only what
// was prepared, edits each the right way, and never invents a compaction summary.
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { handoffThread } from "../../../test/fixtures/handoffThread";
import { render } from "../../../test/render";
import { CompactionKeptDialog, HandoffSentDialog, countWords } from "./ContextSentPanel";

type HandoffItem = Extract<OrchestrationV2TurnItem, { type: "handoff" }>;
const detailOf = (options?: { readonly waiting?: boolean }) =>
  Object.values(handoffThread(options).details).find(
    (item): item is HandoffItem => item.type === "handoff",
  )!;
const noop = () => undefined;
it("shows what was sent, short first, with what was carried and left out", async () => {
  await using _screen = await render(
    <HandoffSentDialog open onClose={noop} target="Neon" reason="switch" detail={detailOf()} />,
  );
  const dialog = page.getByRole("dialog", { name: "Sent to Neon" });
  await expect.element(dialog.getByText(/Added to the history Neon starts from/)).toBeVisible();
  // Twelve lines until asked: the last line is there but clipped.
  const text = dialog.getByText(/Do the webhook next\./).element();
  expect(text.scrollHeight).toBeGreaterThan(text.clientHeight);
  await userEvent.click(dialog.getByRole("button", { name: "Show everything" }));
  await expect.element(dialog.getByRole("button", { name: "Show less" })).toBeVisible();
  expect(text.scrollHeight).toBe(text.clientHeight);
  // Reading only: nothing here edits what was sent.
  await expect.element(dialog.getByRole("button", { name: "Copy" })).toBeVisible();
  expect(dialog.getByRole("button", { name: /Edit|correction/ }).elements()).toHaveLength(0);

  await userEvent.click(dialog.getByRole("tab", { name: "Messages carried over (2)" }));
  await expect.element(dialog.getByText("Add the refund endpoint and tests.")).toBeVisible();
  await userEvent.click(dialog.getByRole("tab", { name: "Left out" }));
  await expect
    .element(dialog.getByText("6 older items did not fit and were left out."))
    .toBeVisible();
  await expect
    .element(dialog.getByText(/Kept 25% of the conversation · 2 of 8 items/))
    .toBeVisible();
  expect(countWords(" one  two\nthree ")).toBe(3);
});

it("says when a handoff has not gone out yet", async () => {
  await using _screen = await render(
    <HandoffSentDialog
      open
      onClose={noop}
      target="Neon"
      reason="switch"
      detail={detailOf({ waiting: true })}
    />,
  );
  const dialog = page.getByRole("dialog", { name: "Will be sent to Neon" });
  await expect.element(dialog.getByText(/Not sent yet/)).toBeVisible();
  await expect.element(dialog.getByText(/Add the refund endpoint and tests/)).toBeVisible();
});

it("labels an old chat's text as prepared and hides what the record does not say", async () => {
  const { sentText: _sentText, sentAs: _sentAs, ...prepared } = detailOf();
  await using _screen = await render(
    <HandoffSentDialog
      open
      onClose={noop}
      target="Neon"
      reason="resume_fallback"
      detail={{ ...prepared, carriedOver: { messages: [] } }}
    />,
  );
  const dialog = page.getByRole("dialog", { name: "Prepared for Neon" });
  await expect.element(dialog.getByText(/The exact text sent was not saved/)).toBeVisible();
  expect(dialog.getByRole("tab").elements()).toHaveLength(0);
  await expect.element(dialog.getByText(/of the conversation/)).not.toBeInTheDocument();
  await expect.element(dialog.getByText(/could not reopen its earlier session/)).toBeVisible();
});

it("says plainly when a provider shares no compaction summary", async () => {
  await using _screen = await render(
    <CompactionKeptDialog
      open
      onClose={noop}
      provider="Codex"
      before="182K"
      after="14K"
      summary={null}
    />,
  );
  await expect
    .element(
      page
        .getByRole("dialog", { name: "What Codex kept" })
        .getByText(
          "Codex compacts its own history and does not share the summary. Before: 182K tokens. After: 14K.",
        ),
    )
    .toBeVisible();
});
