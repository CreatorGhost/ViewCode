import { assert, it } from "@effect/vitest";
import { CursorDriver } from "@t3tools/provider-cursor/server";

import { BUILT_IN_DRIVERS, BUILT_IN_USAGE_DRIVERS } from "./builtInDrivers.ts";

// ViewCode guard: since 2026-12-31 Cursor runs T3 Code's SDK driver and nothing else (the
// cursor-agent runtime was removed, docs/internals/viewcode.md). A merge must not swap the Cursor
// driver or drop ViewCode's own providers without this failing.
it("runs Cursor through T3 Code's SDK driver and keeps the ViewCode providers", () => {
  const byKind = new Map(BUILT_IN_DRIVERS.map((driver) => [String(driver.driverKind), driver]));
  assert.strictEqual(byKind.get("cursor"), CursorDriver);
  assert.include(BUILT_IN_USAGE_DRIVERS, CursorDriver);
  assert.includeMembers([...byKind.keys()], ["commandCode", "droid", "devin", "githubCopilot"]);
});
