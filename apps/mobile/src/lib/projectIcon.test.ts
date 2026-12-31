import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { describe, expect, it } from "vite-plus/test";

import {
  projectColorsUsedElsewhere,
  resolveProjectChipIcon,
  resolveProjectIconGlyph,
} from "./projectIcon";

describe("resolveProjectIconGlyph", () => {
  it("draws web's popular Lucide icons with their color", () => {
    expect(
      resolveProjectIconGlyph({ kind: "lucide", name: "rocket", color: "violet" }, "App"),
    ).toEqual({ kind: "lucide", name: "rocket", color: "violet" });
  });

  it("falls back to a colored monogram for Lucide icons mobile lacks", () => {
    expect(
      resolveProjectIconGlyph({ kind: "lucide", name: "tractor", color: "green" }, "Farm app"),
    ).toEqual({ kind: "monogram", text: "FA", color: "green" });
  });
});

describe("projectColorsUsedElsewhere", () => {
  it("collects the colours of every other folder from any of its checkouts", () => {
    const groups = [
      { key: "a", members: [{ project: { projectColor: "blue" as const } }] },
      { key: "b", members: [{ project: {} }, { project: { projectColor: "rose" as const } }] },
      { key: "c", members: [{ project: { projectColor: null } }] },
    ];
    expect([...projectColorsUsedElsewhere(groups, "a")]).toEqual(["rose"]);
    expect([...projectColorsUsedElsewhere(groups, "c")].sort()).toEqual(["blue", "rose"]);
  });
});

const project = (title: string, projectIcon?: ProjectIconOverride) => ({
  title,
  workspaceRoot: `/work/${title}`,
  projectIcon,
});

describe("resolveProjectChipIcon", () => {
  const favicon = () => "https://env.example/favicon.png";

  it("prefers a custom icon over the favicon", () => {
    expect(
      resolveProjectChipIcon(
        project("t3code", { kind: "monogram", text: "Q7", color: "violet" }),
        null,
        favicon,
      ),
    ).toEqual({ kind: "monogram", text: "Q7", color: "violet" });
    expect(
      resolveProjectChipIcon(project("t3code", { kind: "emoji", emoji: "🚀" }), null, favicon),
    ).toEqual({ kind: "emoji", emoji: "🚀" });
    expect(
      resolveProjectChipIcon(
        project("lucide proj", { kind: "lucide", name: "rocket", color: "emerald" }),
        null,
        favicon,
      ),
    ).toEqual({ kind: "lucide", name: "rocket", color: "emerald" });
  });
});
