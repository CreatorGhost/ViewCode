// oxlint-disable effecttsgo/node-builtin-import -- a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { searchSettings } from "./settingsSearch";

const source = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// ViewCode guard: computer use was a dropdown called "Computer" at the bottom of Devices settings,
// which nobody found. It is a headed section with a command palette entry and plain search words;
// these live in upstream-owned files that a merge can quietly reset.
describe("computer use front door", () => {
  it("is found by the words people use for it", () => {
    for (const query of [
      "computer use",
      "control my computer",
      "screen",
      "mouse",
      "keyboard",
      "click",
    ]) {
      expect(searchSettings(query).map((item) => item.id)).toContain("computer-use");
    }
  });

  it("has its own heading, and the palette entry opens that section", () => {
    expect(source("IntegrationsSettings.tsx")).toContain(
      '<SettingsSection id="computer" title="Let the agent use this computer">',
    );
    const palette = source("../CommandPalette.tsx");
    const entry = palette.slice(palette.indexOf('value: "action:computer-use"'));
    expect(entry.slice(0, entry.indexOf("actionItems.push"))).toMatch(
      /to: "\/settings\/devices",\s+hash: "computer",/,
    );
    expect(
      searchSettings("computer use").find((item) => item.id === "computer-use")?.targetId,
    ).toBe("computer");
  });
});
