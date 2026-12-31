import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as HttpClient from "effect/http/HttpClient";

import * as AntigravityInstallation from "./AntigravityInstallation.ts";
import * as ModelManifest from "./ModelManifest.ts";

// ViewCode guard: an app started from the Start menu or Dock can carry a PATH from before agy
// was installed, and Antigravity then showed no models.
it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("standalone agy", (it) => {
  it.effect.skipIf(HostProcess.Platform.defaultValue() === "win32")(
    "finds agy in the standalone installer's folder when PATH does not list it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* fs
          .makeTempDirectoryScoped({ prefix: "vc-agy-home-" })
          .pipe(Effect.flatMap((directory) => fs.realPath(directory)));
        const agy = path.join(home, ".local", "bin", "agy");
        yield* fs.makeDirectory(path.dirname(agy), { recursive: true });
        yield* fs.writeFileString(
          agy,
          "#!/bin/sh\ncase \"$1\" in\n--version) printf '1.5.18\\n';;\nacp) exit 0;;\n*) exit 1;;\nesac\n",
          { mode: 0o755 },
        );
        const installation = yield* AntigravityInstallation.makeAntigravityInstallation({
          baseDir: path.join(home, ".viewcode"),
          releaseAsset: null,
        }).pipe(
          Effect.provideService(HostProcess.Platform, "linux"),
          Effect.provideService(HostProcess.Architecture, "x64"),
          Effect.provideService(HostProcess.Environment, { PATH: "" }),
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.provideService(ModelManifest.ModelManifest, {
            current: Effect.succeed(ModelManifest.BUNDLED_MODEL_MANIFEST),
            refresh: Effect.succeed(ModelManifest.BUNDLED_MODEL_MANIFEST),
            forceRefresh: Effect.succeed(ModelManifest.BUNDLED_MODEL_MANIFEST),
            refreshOnDemand: Effect.succeed(ModelManifest.BUNDLED_MODEL_MANIFEST),
            refreshInBackground: Effect.void,
          }),
          Effect.provideService(
            HttpClient.HttpClient,
            HttpClient.make(() => Effect.die("no network in this test")),
          ),
        );

        expect(yield* installation.resolve(undefined, { PATH: "" })).toMatchObject({
          executablePath: agy,
          source: "path",
        });
      }),
  );
});
