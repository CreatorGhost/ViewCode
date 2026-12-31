import "../../index.css";

import { page, userEvent } from "vite-plus/test/browser";
import { expect, it } from "vite-plus/test";

import { act, render } from "../../../test/render";
import { AppAtomRegistryProvider } from "../../rpc/atomRegistry";
import { ConnectPhoneDialogHost, openConnectDeviceDialog } from "./ConnectPhoneDialog";

const linkField = { name: "Pairing link from the other computer" };

// ViewCode: the dialog opens on three picture tiles instead of toggles, and each tile's view
// has a way back to them.
it("picks a device from three tiles and goes back to them", async () => {
  await using _screen = await render(
    <AppAtomRegistryProvider>
      <ConnectPhoneDialogHost />
    </AppAtomRegistryProvider>,
  );
  await act(() => openConnectDeviceDialog());
  const picker = page.getByRole("dialog", { name: "Connect device" });
  for (const name of [/^Phone/, /^Another computer/, /^This computer/]) {
    await expect.element(picker.getByRole("button", { name })).toBeVisible();
  }

  await userEvent.click(picker.getByRole("button", { name: /^Another computer/ }));
  const join = page.getByRole("dialog", { name: "Another computer" });
  await expect.element(join.getByRole("textbox", linkField)).toBeVisible();

  await userEvent.click(join.getByRole("button", { name: "Back" }));
  await expect.element(picker.getByRole("button", { name: /^This computer/ })).toBeVisible();
});

// ViewCode: "Add computer…" lands on the paste field, which works in an app with no local
// server and refuses anything that is not a pairing link before it reaches the network.
it("opens on adding another computer and rejects a paste that is not a pairing link", async () => {
  await using _screen = await render(
    <AppAtomRegistryProvider>
      <ConnectPhoneDialogHost />
    </AppAtomRegistryProvider>,
  );
  await act(() => openConnectDeviceDialog({ device: "computer", direction: "join" }));
  const dialog = page.getByRole("dialog", { name: "Another computer" });

  const connect = dialog.getByRole("button", { name: "Connect", exact: true });
  await expect.element(connect).toBeDisabled();
  await userEvent.fill(dialog.getByRole("textbox", linkField), "studio.local");
  await userEvent.click(connect);
  await expect.element(dialog.getByText("That is not a pairing link.")).toBeVisible();
});
