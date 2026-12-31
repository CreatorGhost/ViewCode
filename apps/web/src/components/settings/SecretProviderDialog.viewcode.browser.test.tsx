import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { SecretProviderId } from "@t3tools/contracts/secretReference";
import { SecretProviderKind } from "@t3tools/contracts/settings";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { SecretProviderDialog } from "./SecretProviderDialog";
import { SecretSourceInput } from "./SecretSourceInput";

// Guards ViewCode's "Add a password manager": logo tiles first, one setup screen, name under More.
const tile = (kind: string) =>
  document.querySelector<HTMLButtonElement>(`button[data-secret-manager-tile="${kind}"]`);

it("opens on manager tiles, then shows that manager's commands with the name under More", async () => {
  await using _screen = await render(
    <SecretProviderDialog
      onClose={() => {}}
      environmentId={EnvironmentId.make("local")}
      environmentLabel="This computer"
      existingIds={new Set(["bitwarden"])}
    />,
  );
  await expect.element(page.getByRole("heading", { name: "Add a password manager" })).toBeVisible();
  expect(tile("one_password")).not.toBeNull();
  expect(tile("bitwarden_secrets_manager")).not.toBeNull();
  expect(document.querySelector("#secret-provider-name")).toBeNull();

  await userEvent.click(tile("bitwarden")!);
  await expect.element(page.getByRole("heading", { name: "Add Bitwarden" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Copy bw login" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Add", exact: true })).toBeEnabled();
  const more = page.getByRole("button", { name: "More" });
  await expect.element(more).toHaveAttribute("aria-expanded", "false");
  // Pre-filled and already unique, so Add works without opening More.
  expect(document.querySelector<HTMLInputElement>("#secret-provider-name")?.value).toBe(
    "Bitwarden 2",
  );
});

it("shows the reference format once a password manager is the source", async () => {
  const personal = SecretProviderId.make("personal");
  await using screen = await render(
    <SecretSourceInput
      aria-label="API key"
      value=""
      sources={[{ id: personal, kind: SecretProviderKind.make("bitwarden"), label: "Personal" }]}
      onCommit={() => {}}
      onSecretChange={() => {}}
    />,
  );
  await userEvent.click(screen.getByRole("combobox", { name: "API key source" }));
  await userEvent.click(page.getByRole("option", { name: "Personal" }));
  await expect
    .element(screen.getByRole("textbox", { name: "API key reference" }))
    .toHaveAccessibleDescription(/Example: bw:\/\/OpenAI\/password/);
});
