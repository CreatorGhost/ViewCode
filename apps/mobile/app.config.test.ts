import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { afterEach, expect, it, vi } from "vite-plus/test";

import appleAppSiteAssociation from "../web/public/.well-known/apple-app-site-association.json";
import assetLinks from "../web/public/.well-known/assetlinks.json";

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({
  loadRepoEnv: () => ({ APP_VARIANT: process.env.APP_VARIANT }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadConfig(variant: string | undefined) {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  return (await import("./app.config.ts")).default;
}

it.each(["prod"])("rejects APP_VARIANT=%j before selecting production IDs", async (value) => {
  await expect(loadConfig(value)).rejects.toThrow(
    "APP_VARIANT must be development, preview, or production.",
  );
});

// ViewCode ships under its own identifiers so it installs beside the store T3 Code app.
it.each([
  [undefined, "com.viewcode.app"],
  ["production", "com.viewcode.app"],
])("keeps the iOS and Android identifiers for APP_VARIANT=%j", async (value, identifier) => {
  const config = await loadConfig(value);
  expect(config.ios?.bundleIdentifier).toBe(identifier);
  expect(config.android?.package).toBe(identifier);
  // app.t3.codes lists only T3 Code's app IDs, so ViewCode must not claim its thread links:
  // iOS would ignore the claim and Android would ask which app opens every link.
  const host = new URL(DEFAULT_HOSTED_APP_URL).host;
  expect(appleAppSiteAssociation.applinks.details[0]?.appIDs).not.toContain(
    `${config.ios?.appleTeamId}.${identifier}`,
  );
  expect(assetLinks.map((link) => link.target.package_name)).not.toContain(identifier);
  expect(config.ios?.associatedDomains ?? []).not.toContain(`applinks:${host}`);
  expect(
    (config.android?.intentFilters ?? []).flatMap((filter) =>
      [filter.data ?? []].flat().map((data) => data.host),
    ),
  ).not.toContain(host);
});
