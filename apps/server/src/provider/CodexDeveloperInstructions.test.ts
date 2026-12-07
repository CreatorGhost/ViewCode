import * as NodeAssert from "node:assert/strict";

import {
  BROWSER_CLI_GUIDANCE,
  VIEWCODE_DIAGRAMS_GUIDANCE,
  VIEWCODE_DRAFTS_GUIDANCE,
} from "@t3tools/provider-core/server/runtimeInstructions";
import { describe, it } from "vite-plus/test";

import {
  buildCodexAdditionalContext,
  CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
} from "./CodexDeveloperInstructions.ts";

describe("buildCodexAdditionalContext", () => {
  describe.each([
    { model: "custom-model", modelName: "Custom 🦊 Model", reasoningEffort: "xhigh" },
    { model: "gpt-5.3-codex", reasoningEffort: "high", browserCli: true },
  ])("with runtime $model", (runtime) => {
    it.each([{ browser: true, device: true }])(
      "keeps every entry within Codex's per-entry cap with tools %j",
      (availability) => {
        const context = buildCodexAdditionalContext(runtime, availability);

        for (const [key, entry] of Object.entries(context)) {
          // Codex counts ceil(UTF-8 bytes / 4) tokens, excluding keys and wrappers.
          const bytes = Buffer.byteLength(entry.value, "utf8");
          const limit = CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES;
          NodeAssert.ok(
            bytes <= limit,
            `${key}: ${bytes} UTF-8 bytes exceeds Codex's ${limit}-byte per-entry cap by ${bytes - limit} bytes; split the instructions into separate entries to avoid silent truncation`,
          );
        }
      },
    );
  });
});

describe("ViewCode guidance", () => {
  it("sends diagrams and drafts guidance, and the browser CLI only when the thread has it", () => {
    const runtime = { model: "gpt-5.3-codex", reasoningEffort: "high" };
    const context = buildCodexAdditionalContext(runtime);
    NodeAssert.equal(context.viewcode_diagrams?.value, VIEWCODE_DIAGRAMS_GUIDANCE);
    NodeAssert.equal(context.viewcode_drafts?.value, VIEWCODE_DRAFTS_GUIDANCE);
    NodeAssert.equal(context.viewcode_browser, undefined);
    NodeAssert.equal(
      buildCodexAdditionalContext({ ...runtime, browserCli: true }).viewcode_browser?.value,
      BROWSER_CLI_GUIDANCE,
    );
  });
});
