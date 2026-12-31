import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../test/render";
import type { EnvMode } from "./BranchToolbar.logic";
import { BranchToolbarEnvModeSelector } from "./BranchToolbarEnvModeSelector";

function Harness() {
  const [mode, setMode] = useState<EnvMode>("local");
  return (
    <BranchToolbarEnvModeSelector
      envLocked={false}
      effectiveEnvMode={mode}
      activeWorktreePath={null}
      onEnvModeChange={setMode}
      more={<p>Branch goes here</p>}
    />
  );
}

it("picks where the work happens from two picture tiles", async () => {
  // The standalone control uses no routes.
  await using screen = await render(<Harness />, { router: false });
  const trigger = screen.getByRole("button", { name: "Workspace" });
  await expect.element(trigger).toHaveTextContent("In my folder");
  await trigger.click();

  const mine = page.getByRole("button", { name: "In my folder", exact: true });
  const copy = page.getByRole("button", { name: "In a separate copy", exact: true });
  await expect.element(mine).toHaveAttribute("aria-pressed", "true");
  await expect.element(mine).toHaveAccessibleDescription("Edits your files directly.");
  await expect.element(copy).toHaveAccessibleDescription("Your files stay untouched.");
  await expect.element(page.getByText("Branch goes here")).toBeVisible();

  await copy.click();
  await expect.element(copy).not.toBeInTheDocument();
  await expect.element(trigger).toHaveTextContent("In a separate copy");
});
