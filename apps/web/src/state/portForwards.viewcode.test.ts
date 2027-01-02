// oxlint-disable effecttsgo/node-builtin-import -- reads this app's own sources, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, "..", file), "utf8");

describe("port forwarding (ViewCode)", () => {
  // The "is this environment my own computer" probe ran for every remote chat opened and again
  // every 30 seconds after it failed. The Windows desktop app closed within a second of it.
  it("never probes an environment until someone forwards a port", () => {
    for (const file of [
      "state/portForwards.ts",
      "browser/useOpenInSystemBrowser.ts",
      "components/chat/ThreadServersPanel.tsx",
      "components/CommandPalettePortForwardItems.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/sharesLoopback|useForwardLocality|forwardLocalit/);
    }
  });

  it("opens the page directly when a forward reports this computer", () => {
    expect(read("browser/useOpenInSystemBrowser.ts")).toContain("isSameMachineForward");
    expect(read("components/chat/ThreadServersPanel.tsx")).toContain("isSameMachineForward");
  });
});
