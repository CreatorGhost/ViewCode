// oxlint-disable effecttsgo/node-builtin-import -- a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";

// SecretRequestCard is upstream's file. Upstream checks a scope only for reference answers, so
// on a read-only connection the typed secret was sent and then refused. A merge that takes
// upstream's copy drops ViewCode's lock without a type error.
it("locks the secret card on a connection that cannot operate the thread", () => {
  const card = NodeFS.readFileSync(
    NodePath.join(import.meta.dirname, "SecretRequestCard.tsx"),
    "utf8",
  );
  expect(card).toContain(
    "useEnvironmentScopeDenied(props.environmentId, AuthOrchestrationOperateScope)",
  );
  expect(card).toContain("const locked = submitting || readOnly;");
  // Every field, the source picker, Save and Decline; nothing is sent or filled from a paste.
  expect(card.match(/disabled=\{locked( \|\| !canSave)?\}/g)).toHaveLength(5);
  expect(card).toContain("if (input === null || inFlight.current || readOnly) return;");
  expect(card).toContain("if (inFlight.current || source !== null || readOnly) return false;");
});
