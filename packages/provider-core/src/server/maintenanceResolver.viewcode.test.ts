// @effect-diagnostics nodeBuiltinImport:off
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import {
  createProviderVersionAdvisory,
  makePackageManagedProviderMaintenanceResolver,
  makeTargetedProviderUpdateAction,
  resolveProviderMaintenanceCapabilitiesEffect,
} from "./maintenanceResolver.ts";

// ViewCode guard: a provider that is not installed used to get only a sentence
// naming a command. With npm present, Settings can install it in one click.

const packageTool = makePackageManagedProviderMaintenanceResolver({
  provider: ProviderDriverKind.make("packageTool"),
  npmPackageName: "@example/package-tool",
  nativeUpdate: null,
});
const windowsHost = HostProcess.Platform.defaultValue() === "win32";

const withBin = (commands: ReadonlyArray<string>) => {
  const bin = NodeFS.mkdtempSync(NodePath.join(NodeFS.realpathSync(NodeOS.tmpdir()), "vc-bin-"));
  for (const command of commands) {
    NodeFS.writeFileSync(NodePath.join(bin, command), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  return bin;
};

it.effect.skipIf(windowsHost)("offers an npm install for a provider that is not installed", () =>
  Effect.gen(function* () {
    const capabilities = yield* resolveProviderMaintenanceCapabilitiesEffect(packageTool, {
      binaryPath: "package-tool",
      env: { PATH: withBin(["npm"]) },
    });

    expect(capabilities.update?.command).toBe(
      "npm install -g --allow-scripts=@example/package-tool @example/package-tool@latest",
    );
    const advisory = createProviderVersionAdvisory({
      driver: ProviderDriverKind.make("packageTool"),
      currentVersion: null,
      maintenanceCapabilities: capabilities,
    });
    expect(advisory.canUpdate).toBe(true);
    expect(advisory.updateCommand).toBe(capabilities.update?.command);
    // A recommended version can be installed the same way.
    expect(makeTargetedProviderUpdateAction(capabilities, "1.2.3")?.args.at(-1)).toBe(
      "@example/package-tool@1.2.3",
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect.skipIf(windowsHost)("offers nothing without npm, or for a configured path", () =>
  Effect.gen(function* () {
    const withoutNpm = yield* resolveProviderMaintenanceCapabilitiesEffect(packageTool, {
      binaryPath: "package-tool",
      env: { PATH: withBin([]) },
    });
    const configuredPath = yield* resolveProviderMaintenanceCapabilitiesEffect(packageTool, {
      binaryPath: "/opt/tools/package-tool",
      env: { PATH: withBin(["npm"]) },
    });

    expect(withoutNpm.update).toBeNull();
    expect(configuredPath.update).toBeNull();
  }).pipe(Effect.provide(NodeServices.layer)),
);
