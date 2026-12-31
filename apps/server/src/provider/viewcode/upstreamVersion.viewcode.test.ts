import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import manifest from "../model-manifest.json" with { type: "json" };
import { resolveProviderCompatibility } from "../providerCompatibility.ts";
import { VIEWCODE_UPSTREAM_T3CODE_VERSION } from "./upstreamVersion.ts";

describe("provider compatibility in ViewCode", () => {
  it("applies manifest entries written for the upstream release ViewCode is merged from", () => {
    const antigravity = manifest.compatibility.find((entry) => entry.driver === "antigravity");
    expect(antigravity?.t3CodeRange).toBeDefined();
    // ViewCode's own release number (0.1.x) is below this range; the upstream version is not.
    const advisory = resolveProviderCompatibility(
      manifest.compatibility as never,
      ProviderDriverKind.make("antigravity"),
      "1.4.5",
    );
    expect(advisory?.status).toBe("broken");
    expect(VIEWCODE_UPSTREAM_T3CODE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
