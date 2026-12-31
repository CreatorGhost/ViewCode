import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { AddProviderInstanceDialog } from "./AddProviderInstanceDialog";

// Guards ViewCode's "Add an AI account": logo tiles first, then the name, colour behind More.
const dialog = (initialProvider?: string) => (
  <AddProviderInstanceDialog
    open
    environmentId={EnvironmentId.make("local")}
    environmentLabel="This computer"
    onOpenChange={() => {}}
    {...(initialProvider ? { initialProvider: ProviderDriverKind.make(initialProvider) } : {})}
  />
);
const tile = (driver: string) =>
  document.querySelector<HTMLButtonElement>(`button[data-provider-tile="${driver}"]`);
const somethingElse = () =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === "Something else",
  );

it("opens on logo tiles and keeps the agent search behind Something else", async () => {
  await using _screen = await render(dialog());
  expect(document.body.textContent).toContain("Add an AI account");
  expect(tile("claudeAgent")).not.toBeNull();
  expect(tile("codex")).not.toBeNull();
  expect(document.querySelector('[role="radio"], #add-provider-label:not(.hidden *)')).toBeNull();
  expect(somethingElse()?.getAttribute("aria-expanded")).toBe("false");
});

it("opens straight at a preselected provider with its name shown and More closed", async () => {
  await using _screen = await render(dialog("claudeAgent"));
  expect(tile("claudeAgent")).toBeNull();
  expect(document.body.textContent).toContain("Add Claude");
  const more = [...document.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === "More",
  );
  expect(more?.getAttribute("aria-expanded")).toBe("false");
  // With the name under More too, this step had nothing on it to fill in.
  const name = document.querySelector<HTMLInputElement>("#add-provider-label");
  expect(name?.value).toBe("Claude 2");
  expect(name?.closest("[data-advanced]")).toBeNull();
});
