import type { ServerProviderVersionAdvisory } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import { getProviderInstallPresentation } from "./providerInstallPresentation";

const advisory = (overrides: Partial<ServerProviderVersionAdvisory>) =>
  ({
    status: "unknown",
    currentVersion: null,
    latestVersion: null,
    updateCommand: "npm install -g @example/tool@latest",
    canUpdate: true,
    canInstallVersion: true,
    checkedAt: null,
    message: null,
    ...overrides,
  }) as ServerProviderVersionAdvisory;

describe("getProviderInstallPresentation", () => {
  it("offers the install and its command for a provider that is not installed", () => {
    expect(getProviderInstallPresentation({ installed: false, advisory: advisory({}) })).toEqual({
      title: "Not installed",
      detail: "Install it here, or run the command in a terminal yourself.",
      updateCommand: "npm install -g @example/tool@latest",
      emphasis: "normal",
      targetVersion: null,
    });
  });

  it("stays out of the way for an installed provider, even with no version read", () => {
    expect(getProviderInstallPresentation({ installed: true, advisory: advisory({}) })).toBeNull();
    expect(
      getProviderInstallPresentation({ installed: undefined, advisory: advisory({}) }),
    ).toBeNull();
  });

  it("offers nothing when the server cannot install it", () => {
    expect(
      getProviderInstallPresentation({
        installed: false,
        advisory: advisory({ canUpdate: false, updateCommand: null }),
      }),
    ).toBeNull();
    expect(getProviderInstallPresentation({ installed: false, advisory: undefined })).toBeNull();
  });
});
