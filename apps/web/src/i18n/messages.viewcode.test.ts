// oxlint-disable effecttsgo/node-builtin-import -- reads this app's own sources, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { msg } from "gt-react";
import { describe, expect, it } from "vite-plus/test";

import { m } from "./messages";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, "..", file), "utf8");

// ViewCode guard (0.1.16 merge): upstream dropped the module-level `m` for `mSource` and
// `getMessages()`; ViewCode's toasts, stores and dialogs still resolve copy with it.
describe("ViewCode's message resolver (web)", () => {
  it("resolves a message outside React", () => {
    expect(m(msg("Try again."))).toBe("Try again.");
  });

  it("does not read gt-i18n's I18nCache, which a production browser build never creates", () => {
    // The packaged app showed "Try again" on /usage: every m() call threw there.
    expect(read("i18n/messages.ts")).not.toMatch(/export \{ m \} from "gt-i18n"/);
  });

  it("keeps the hooks and exports ViewCode's own code reads", () => {
    expect(read("state/entities.ts")).toContain("export function useThreadShells(");
    expect(read("components/chat/V2LifecycleRow.tsx")).toContain(
      "export function SubagentElapsed(",
    );
  });
});
