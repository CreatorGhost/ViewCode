// @effect-diagnostics nodeBuiltinImport:off - reads runtime.ts to check the options survive a merge.
import * as NodeFS from "node:fs";
import { expect, it } from "vite-plus/test";

import { VIEWCODE_MOBILE_CONNECTION_OPTIONS } from "./viewcodeConnectionOptions";

it("connects phones over the first route that answers, with a short retry ceiling", () => {
  expect(VIEWCODE_MOBILE_CONNECTION_OPTIONS).toEqual({
    routeOrder: "responsive",
    retryMaxDelayMs: 20_000,
  });
  const runtime = NodeFS.readFileSync(new URL("./runtime.ts", import.meta.url), "utf8");
  expect(runtime).toContain("...VIEWCODE_MOBILE_CONNECTION_OPTIONS,");
  expect(runtime).not.toMatch(/routeOrder:/);
});
