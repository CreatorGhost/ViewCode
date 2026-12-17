// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
// ViewCode: lists the lint findings the upstream T3 Code merge exposed in ViewCode files, so
// vite.config.ts reports them as warnings while every other file stays strict. Run with
// `--write` after fixing files to shrink the list; it never adds a finding unless asked to.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const BASELINE = NodePath.join(import.meta.dirname, "..", "viewcode-lint-baseline.json");

interface Diagnostic {
  readonly code?: string;
  readonly severity: string;
  readonly filename: string;
}

const ruleName = (code: string) => code.replace(/^(\w+)\((.+)\)$/, "$1/$2");

const previous: Record<string, ReadonlyArray<string>> = NodeFS.existsSync(BASELINE)
  ? JSON.parse(NodeFS.readFileSync(BASELINE, "utf8"))
  : {};
const known = new Set(
  Object.entries(previous).flatMap(([rule, files]) => files.map((file) => `${rule}\0${file}`)),
);

const root = NodePath.join(import.meta.dirname, "..");
// The config loads the effecttsgo plugin, which only the Effect build of Oxlint provides.
const result = NodeChildProcess.spawnSync(
  process.execPath,
  [
    NodePath.join(root, "node_modules/@effect/tsgo/dist/effect-tsgo.cjs"),
    "vp",
    "lint",
    "--format",
    "json",
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
);
const { diagnostics } = JSON.parse(result.stdout) as { diagnostics: ReadonlyArray<Diagnostic> };

const addNew = process.argv.includes("--add");
const next = new Map<string, Set<string>>();
for (const diagnostic of diagnostics) {
  if (!diagnostic.code) continue;
  const rule = ruleName(diagnostic.code);
  const key = `${rule}\0${diagnostic.filename}`;
  const keep = known.has(key) || (addNew && diagnostic.severity === "error");
  if (!keep) continue;
  next.set(rule, (next.get(rule) ?? new Set()).add(diagnostic.filename));
}

const baseline = Object.fromEntries(
  [...next.keys()].sort().map((rule) => [rule, [...(next.get(rule) ?? [])].sort()]),
);
const text = `${JSON.stringify(baseline, null, 2)}\n`;
if (process.argv.includes("--write") || addNew) {
  NodeFS.writeFileSync(BASELINE, text);
  console.log(`Wrote ${NodePath.basename(BASELINE)}.`);
} else if (NodeFS.existsSync(BASELINE) && NodeFS.readFileSync(BASELINE, "utf8") !== text) {
  console.log("Fixed findings can leave the baseline: run with --write.");
}
