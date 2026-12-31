import "../../index.css";

import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ComponentProps } from "react";
import { page } from "vite-plus/test/browser";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { ThreadHandoffDialogView } from "./ThreadHandoffDialogView";

const base: ComponentProps<typeof ThreadHandoffDialogView> = {
  source: "MacBook Air",
  loading: false,
  error: null,
  tiles: [],
  selected: null,
  onSelect: () => {},
  onAdd: () => {},
  detail: null,
  primaryLabel: "Move chat",
  primaryDisabled: true,
  onPrimary: () => {},
  confirm: null,
  onClose: () => {},
};

// ViewCode: with nothing to move to, the dialog offers to add a computer instead of sending
// the user to Settings to link one.
it("offers to add a computer when there is none", async () => {
  let added = 0;
  await using _screen = await render(<ThreadHandoffDialogView {...base} onAdd={() => added++} />);
  const dialog = page.getByRole("dialog", { name: "Move this chat" });
  await expect.element(dialog.getByText("No other computer yet.")).toBeVisible();
  await dialog.getByRole("button", { name: "Add a computer" }).click();
  expect(added).toBe(1);
});

// ViewCode: a link is granted only from this screen's Allow button, which says what it grants
// and is absent while a managed policy refuses the link.
it("asks before linking and shows a policy refusal in place of Allow", async () => {
  const confirm = {
    target: "Studio",
    stop: null,
    busy: false,
    error: null,
    onAllow: () => {},
    onBack: () => {},
  };
  const tile = {
    environmentId: EnvironmentId.make("env-studio"),
    label: "Studio",
    machine: "laptop" as const,
    status: "ready" as const,
    option: null,
    unlinked: null,
  };
  const screen = await render(
    <ThreadHandoffDialogView {...base} tiles={[tile]} confirm={confirm} />,
  );
  await using _screen = screen;
  const dialog = page.getByRole("dialog", {
    name: "Let chats move from MacBook Air to Studio?",
  });
  await expect.element(dialog.getByText(/asking before every edit and command/)).toBeVisible();
  await expect.element(dialog.getByRole("button", { name: "Allow and move" })).toBeVisible();

  await screen.rerender(
    <ThreadHandoffDialogView
      {...base}
      tiles={[tile]}
      confirm={{ ...confirm, stop: { kind: "policy", message: "Acme turned this off." } }}
    />,
  );
  await expect.element(dialog.getByText("Acme turned this off.")).toBeVisible();
  await expect
    .element(dialog.getByRole("button", { name: "Allow and move" }))
    .not.toBeInTheDocument();
});
