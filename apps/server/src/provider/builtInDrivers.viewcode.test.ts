import { assert, it } from "@effect/vitest";

import { BUILT_IN_DRIVERS, BUILT_IN_USAGE_DRIVERS } from "./builtInDrivers.ts";
import { ViewCodeCursorDriver } from "./viewcode/cursorDriver.ts";

// ViewCode guard: the import is an alias of upstream's name, so a merge can bring back upstream's
// SDK driver without a conflict, and managed Macs then lose the signed cursor-agent runtime.
it("runs Cursor through ViewCode's driver and keeps the ViewCode providers", () => {
  const byKind = new Map(BUILT_IN_DRIVERS.map((driver) => [String(driver.driverKind), driver]));
  assert.strictEqual(byKind.get("cursor"), ViewCodeCursorDriver);
  assert.include(BUILT_IN_USAGE_DRIVERS, ViewCodeCursorDriver);
  assert.includeMembers([...byKind.keys()], ["commandCode", "droid", "devin", "githubCopilot"]);
});
