import { describe, expect, it } from "vite-plus/test";

import { mergeMissing, mergeMissingMcpServers } from "./ClaudeAccountSeed.ts";

describe("mergeMissing", () => {
  it("adds missing settings and keeps the account's own", () => {
    expect(
      mergeMissing(
        { effortLevel: "low", modelSettings: { "claude-opus-5-5": { effortLevel: "low" } } },
        {
          effortLevel: "high",
          enabledPlugins: { "a@m": true },
          modelSettings: { "claude-opus-5-5": { autoCompactWindow: 1000000 } },
        },
      ),
    ).toEqual({
      effortLevel: "low",
      enabledPlugins: { "a@m": true },
      modelSettings: { "claude-opus-5-5": { effortLevel: "low", autoCompactWindow: 1000000 } },
    });
  });

  it("starts from the source when the account has nothing", () => {
    expect(mergeMissing(undefined, { a: 1 })).toEqual({ a: 1 });
  });
});

describe("mergeMissingMcpServers", () => {
  it("copies only MCP servers, never logins", () => {
    expect(
      mergeMissingMcpServers(
        { oauthAccount: { email: "personal" }, mcpServers: { mine: { url: "x" } } },
        {
          oauthAccount: { email: "work" },
          mcpServers: { mine: { url: "y" }, mobbin: { url: "https://api.mobbin.com/mcp" } },
        },
      ),
    ).toEqual({
      oauthAccount: { email: "personal" },
      mcpServers: { mine: { url: "x" }, mobbin: { url: "https://api.mobbin.com/mcp" } },
    });
  });
});
