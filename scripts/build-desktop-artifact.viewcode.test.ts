// @effect-diagnostics nodeBuiltinImport:off - reads repo manifests to check ViewCode's packaging pins survive a merge.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it as effectIt } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import { describe, expect, it } from "vite-plus/test";

import {
  createBuildConfig,
  MAC_SERVER_RUNTIME_EXTRA_RESOURCE,
  MAC_SERVER_RUNTIME_NODE_MODULES_EXTRA_RESOURCE,
  stageWindowsServerDist,
} from "./build-desktop-artifact.ts";

const root = NodePath.join(import.meta.dirname, "..");

// ViewCode guards for the packaged Mac app with the bundled t3 server.
describe("desktop build (ViewCode)", () => {
  // electron-builder always drops a resource's top-level node_modules; without its own
  // entry the bundled t3 server ships without them and dies on launch.
  it("ships the bundled server's node_modules as a resource of their own", () => {
    expect(MAC_SERVER_RUNTIME_NODE_MODULES_EXTRA_RESOURCE).toEqual({
      from: `${MAC_SERVER_RUNTIME_EXTRA_RESOURCE.from}/node_modules`,
      to: `${MAC_SERVER_RUNTIME_EXTRA_RESOURCE.to}/node_modules`,
      filter: ["**/*", "**/node_modules/**/*"],
    });
  });

  // The staged install has no lockfile, so a range floats past the patched version and the
  // install fails with ERR_PNPM_UNUSED_PATCH.
  it("pins node-pty to the version its patch is for", () => {
    const server = JSON.parse(
      NodeFS.readFileSync(NodePath.join(root, "apps/server/package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    const workspace = NodeFS.readFileSync(NodePath.join(root, "pnpm-workspace.yaml"), "utf8");
    const patched = /^\s+node-pty@([^:]+):/m.exec(workspace)?.[1];
    expect(patched).toBeDefined();
    expect(server.dependencies["node-pty"]).toBe(patched);
  });

  // ViewCode renamed the Linux executable; the launch check must start that file, not upstream's.
  it("launch-checks the Linux AppImage by its ViewCode executable name", () => {
    const builder = NodeFS.readFileSync(
      NodePath.join(root, "scripts/build-desktop-artifact.ts"),
      "utf8",
    );
    const linux = builder.slice(builder.indexOf("buildConfig.linux = {"));
    const executable = /executableName: "([^"]+)"/.exec(linux)?.[1];
    expect(executable).toBe("viewcode");
    const workflow = NodeFS.readFileSync(
      NodePath.join(root, ".github/workflows/release-desktop.yml"),
      "utf8",
    );
    expect(workflow).toContain(`"$RUNNER_TEMP/squashfs-root/${executable}"`);
  });

  // macOS 15 runners default to an Xcode too old for the Apple Speech helper packaging requires.
  it("selects Xcode 26 or later before packaging the Mac app", () => {
    const workflow = NodeFS.readFileSync(
      NodePath.join(root, ".github/workflows/release-desktop.yml"),
      "utf8",
    );
    const select = workflow.indexOf("- name: Select Xcode 26 or later");
    expect(select).toBeGreaterThan(-1);
    expect(select).toBeLessThan(workflow.indexOf("- name: Build desktop artifact"));
  });

  // Without a Developer ID the Mac app is signed ad-hoc, which Apple Silicon needs to launch it.
  effectIt.effect(
    "signs unsigned macOS builds ad-hoc without hardened runtime or notarization",
    () =>
      Effect.gen(function* () {
        const config = yield* createBuildConfig(
          "mac",
          "dmg",
          "1.2.3",
          false,
          false,
          undefined,
          undefined,
        );

        const mac = config.mac as Record<string, unknown>;
        expect(mac.identity).toBe("-");
        expect(mac.hardenedRuntime).toBe(false);
        expect(mac.notarize).toBe(false);
        expect(mac).not.toHaveProperty("sign");
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} })),
            NodeServices.layer,
          ),
        ),
      ),
  );

  effectIt.effect(
    "keeps Developer ID signing and notarization defaults for signed macOS builds",
    () =>
      Effect.gen(function* () {
        const config = yield* createBuildConfig(
          "mac",
          "dmg",
          "1.2.3",
          true,
          false,
          undefined,
          undefined,
        );

        const mac = config.mac as Record<string, unknown>;
        expect(mac).not.toHaveProperty("identity");
        expect(mac).not.toHaveProperty("hardenedRuntime");
        expect(mac).not.toHaveProperty("notarize");
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} })),
            NodeServices.layer,
          ),
        ),
      ),
  );

  // Upstream's Assets.car holds T3 Code's icon, and its mac branch sets its own afterPack.
  effectIt.effect("keeps ViewCode's icon and the local signing hook in macOS builds", () =>
    Effect.gen(function* () {
      const config = yield* createBuildConfig(
        "mac",
        "dmg",
        "1.2.3",
        false,
        false,
        undefined,
        undefined,
      );

      expect(config.afterPack).toMatch(/mac-local-sign-after-pack\.ts$/);
      expect(JSON.stringify(config.mac)).not.toMatch(/Assets\.car|CFBundleIconName/);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          ConfigProvider.layer(
            ConfigProvider.fromEnv({ env: { VIEWCODE_MAC_LOCAL_SIGN_IDENTITY: "Local" } }),
          ),
          NodeServices.layer,
        ),
      ),
    ),
  );

  it("releases the asset names the build writes", () => {
    const workflow = NodeFS.readFileSync(
      NodePath.join(root, ".github/workflows/release.yml"),
      "utf8",
    );
    expect(workflow).toContain("release-assets/ViewCode-*%s");
    expect(workflow).not.toContain("release-assets/T3-Code-*");
  });
  // Nothing imports these: the server starts them as scripts. Left out of the Windows
  // bundle's entries, the build fails or the Windows app ships without them.
  effectIt.effect("keeps ViewCode's helper scripts in the Windows server bundle", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const source = path.join(dir, "dist");
        const stage = path.join(dir, "stage");
        const helpers = [
          "mcp-stdio-bridge.mjs",
          "viewcode-browser.mjs",
          "viewcode-review.mjs",
          "viewcode-computer.mjs",
        ];
        yield* fs.makeDirectory(source);
        for (const name of ["bin.mjs", "server.mjs", "claude-history-worker.mjs", ...helpers]) {
          yield* fs.writeFileString(
            path.join(source, name),
            `console.log(${JSON.stringify(name)});`,
          );
        }
        yield* stageWindowsServerDist(source, stage, path.join(dir, "server.asar"));
        for (const name of helpers) {
          expect(yield* fs.readFileString(path.join(stage, name))).toContain(name);
        }
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
  );
});
