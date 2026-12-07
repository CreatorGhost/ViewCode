// @effect-diagnostics nodeBuiltinImport:off - Static architecture test scans source files.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { assert, it } from "@effect/vitest";

// Fork migrations may touch the V1 projection tables only to repair schema; reading or
// writing their rows would bypass the native v2 importer.
const viewCodeSchemaMigrations = [
  "ViewCodeMigrations/001_ProjectionThreadsParentThreadId.ts",
  "ViewCodeMigrations/002_ProjectionThreadPullRequestWatch.ts",
  "ViewCodeMigrations/003_ProjectionThreadsKind.ts",
  "ViewCodeMigrations/005_ProjectionThreadsGoalDebugMode.ts",
  "ViewCodeMigrations/006_ProjectionThreadsParentThreadIdIndex.ts",
] as const;

it("allows fork legacy-table migrations only for schema repair, never runtime rows", () => {
  for (const path of viewCodeSchemaMigrations) {
    const source = NodeFS.readFileSync(NodePath.join(import.meta.dirname, path), "utf8");
    assert.match(source, /\b(?:PRAGMA\s+table_info|ALTER\s+TABLE|CREATE\s+INDEX)\b/i, path);
    assert.notMatch(source, /\b(?:SELECT|INSERT|UPDATE|DELETE|REPLACE)\b/i, path);
  }
});
