// oxlint-disable effecttsgo/node-builtin-import -- reads this folder's own sources, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { T3_MCP_TOOL_NAMES } from "@t3tools/shared/t3McpToolPresentation";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// ViewCode guards for wiring the 0.1.16 upstream merge had to redo.
describe("server wiring (ViewCode)", () => {
  it("gives Tailscale Serve the Tailscale switch after upstream moved the layer", () => {
    expect(read("server.ts")).toContain(
      "Layer.merge(layerTailscaleServe.pipe(Layer.provide(layerTailscaleAccess)))",
    );
  });

  it("keeps RockBot's kind check and fresh remote targets in the split RPC groups", () => {
    const ws = read("ws.ts");
    expect(ws).toContain("RockBotService.refusedRockBotKindChange(command, currentKind)");
    expect(ws).toContain("remoteOpenTargets.resolveFreshTargets()");
  });

  it("keeps Cursor and T3 Code chats when the session scan reuses its candidates", () => {
    // Behavior is covered by project/T3CodeImport.test.ts and project/CursorHistory.test.ts.
    expect(read("project/AgentSessionScanner.ts")).toContain(
      '(candidate.source === "cursor" || candidate.source === "t3code")',
    );
  });

  it("presents the session import tools upstream's served toolkit check requires", () => {
    for (const tool of [
      "viewcode_scan_importable_projects",
      "viewcode_list_importable_sessions",
      "viewcode_import_sessions",
    ]) {
      expect(T3_MCP_TOOL_NAMES.has(tool)).toBe(true);
    }
  });
});
