// @effect-diagnostics nodeBuiltinImport:off - Reads the migration's own source.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

/**
 * Upstream's test for this migration only fails where the runtime has SQLite
 * 3.54 or later, so a merge that restores upstream's file would pass on an
 * older Node and break on a newer one.
 */
describe("026_CanonicalizeModelSelectionOptions", () => {
  it("wraps every options subquery in json(), which SQLite 3.54 needs to keep it an array", () => {
    const source = NodeFS.readFileSync(
      NodePath.join(import.meta.dirname, "026_CanonicalizeModelSelectionOptions.ts"),
      "utf8",
    );
    const subqueries = source.match(/SELECT json_group_array\(/g) ?? [];
    const wrapped = source.match(/json\(\(\s*SELECT json_group_array\(/g) ?? [];
    expect(subqueries.length).toBe(4);
    expect(wrapped.length).toBe(subqueries.length);
  });
});
