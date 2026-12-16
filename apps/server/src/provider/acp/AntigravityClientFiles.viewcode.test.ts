import { assert, describe, it } from "@effect/vitest";

import { normalizeClientRequestPath } from "./AntigravityClientFiles.ts";

// ViewCode guard: on Windows the agent's file reads came back missing or outside the workspace.
describe("normalizeClientRequestPath", () => {
  it("reads Windows file URIs and /C:/ drive paths as drive paths", () => {
    assert.strictEqual(
      normalizeClientRequestPath("file:///C:/Users/Dell/My%20Project/a.ts", true),
      "C:/Users/Dell/My Project/a.ts",
    );
    assert.strictEqual(
      normalizeClientRequestPath("/C:/Users/Dell/a.ts", true),
      "C:/Users/Dell/a.ts",
    );
    assert.strictEqual(
      normalizeClientRequestPath("C:\\Users\\Dell\\a.ts", true),
      "C:\\Users\\Dell\\a.ts",
    );
  });

  it("leaves Mac and Linux paths alone, apart from file URIs", () => {
    assert.strictEqual(normalizeClientRequestPath("file:///home/me/a.ts", false), "/home/me/a.ts");
    assert.strictEqual(normalizeClientRequestPath("/C:/odd", false), "/C:/odd");
    assert.strictEqual(normalizeClientRequestPath("src/a.ts", false), "src/a.ts");
  });
});
