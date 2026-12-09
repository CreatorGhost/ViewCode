// @effect-diagnostics nodeBuiltinImport:off - a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// The surface switch has no exhaustive check, so a merge that takes upstream's copy of this
// file drops ViewCode's Review case without a conflict or a type error, and the tab opens empty.
describe("ViewCode right panel wiring", () => {
  it("renders the Review surface", () => {
    const content = read("RightPanelSurfaceContent.tsx");
    expect(content).toContain('import("./ReviewPanel")');
    expect(content).toMatch(/case "review":[\s\S]*?<ReviewPanel threadRef=\{threadRef\}/);
  });
});
