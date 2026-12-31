/// <reference types="node" />
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { parse } from "jsonc-parser";
import { describe, expect, it } from "vite-plus/test";

import { openSettings } from "./settings-navigation";

const APP = NodePath.resolve(import.meta.dirname, "../../..");
const read = (file: string) => NodeFS.readFileSync(NodePath.join(APP, file), "utf8");

const excluded = new Set((parse(read("tsconfig.json")) as { exclude: string[] }).exclude);
const sources = NodeFS.readdirSync(NodePath.join(APP, "src"), { recursive: true, encoding: "utf8" })
  .map((file) => `src/${file.replaceAll("\\", "/")}`)
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file) && !excluded.has(file))
  .map((file) => ({ file, source: read(file) }));

const mountedRoutes = new Set(
  [...read("src/Stack.tsx").matchAll(/^ {4}(\w+): createNativeStackScreen/gm)].map(
    ([, name]) => name!,
  ),
);

const NAVIGATE = /\.(?:navigate|push|replace)\(\s*"(Settings\w*)"/g;
const HELPER = /(?:pushSettingsPage|openSettings|openSettingsPage)\(\s*\w+,\s*"(Settings\w*)"/g;
const ROW = /(?:target|fullScreenTarget)="(Settings\w*)"/g;
const names = (source: string, pattern: RegExp) => [...source.matchAll(pattern)].map((m) => m[1]!);

describe("ViewCode's Settings sheet", () => {
  // Upstream's pages type their targets as strings, so a page missing from the sheet compiles.
  it("mounts every Settings page that shipped code opens", () => {
    const missing = sources.flatMap(({ file, source }) =>
      [NAVIGATE, HELPER, ROW]
        .flatMap((pattern) => names(source, pattern))
        .filter((name) => !mountedRoutes.has(name))
        .map((name) => `${file}: ${name}`),
    );
    expect(missing).toEqual([]);
  });

  // `navigate("SettingsUsage")` finds the page only from inside the sheet's own stack.
  it("opens a page from outside the sheet only through openSettingsPage", () => {
    const outside = sources
      .filter(({ file }) => !file.startsWith("src/features/settings/"))
      .flatMap(({ file, source }) =>
        names(source, NAVIGATE)
          .filter((name) => name !== "SettingsSheet" && name !== "SettingsLegal")
          .map((name) => `${file}: ${name}`),
      );
    expect(outside).toEqual([]);
  });

  it("presents the sheet for upstream's openSettings", () => {
    const actions: unknown[] = [];
    openSettings({ dispatch: (action) => void actions.push(action) }, "SettingsLabs");
    expect(actions).toEqual([
      {
        type: "NAVIGATE",
        payload: {
          name: "SettingsSheet",
          params: {
            screen: "SettingsContent",
            params: { screen: "SettingsLabs", params: undefined },
          },
        },
      },
    ]);
  });
});
