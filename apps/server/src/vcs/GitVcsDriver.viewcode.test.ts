import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { CheckpointRef } from "@t3tools/contracts/baseSchemas";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as GitVcsDriver from "./GitVcsDriver.ts";
import * as VcsProcess from "./VcsProcess.ts";

// ViewCode guard: one path the server could not read failed every checkpoint in
// the project, with no reason shown. Upstream's fix (#38862) covers unreadable
// files; a directory that can be listed but not entered still made git die, as
// an unzipped archive with mode 644 folders did.

const layer = Layer.mergeAll(GitVcsDriver.layerVcs, GitVcsDriver.layer).pipe(
  Layer.provide(
    ServerConfig.layerTest(process.cwd(), { prefix: "viewcode-checkpoint-unreadable-" }),
  ),
  Layer.provideMerge(VcsProcess.layer),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const checkpointRef = CheckpointRef.make("refs/t3/checkpoints/test");

// Root reads everything, so the permission failure only exists for other users.
const cannotLosePermission =
  HostProcess.Platform.defaultValue() === "win32" || process.getuid?.() === 0;

const makeRepository = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const driver = yield* GitVcsDriver.makeVcsDriverShape();
  const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "viewcode-unreadable-" });
  const git = (args: ReadonlyArray<string>) =>
    driver.execute({ operation: "checkpoint-test", cwd, args });
  const write = (file: string, content: string) =>
    fileSystem
      .makeDirectory(path.dirname(path.join(cwd, file)), { recursive: true })
      .pipe(Effect.andThen(fileSystem.writeFileString(path.join(cwd, file), content)));
  /** Drops permissions for the test and gives them back so the folder can be removed. */
  const restrict = (file: string, mode: number, restored: number) =>
    Effect.acquireRelease(fileSystem.chmod(path.join(cwd, file), mode), () =>
      fileSystem.chmod(path.join(cwd, file), restored).pipe(Effect.orDie),
    );
  yield* git(["init"]);
  yield* git(["config", "user.name", "Test"]);
  yield* git(["config", "user.email", "test@test.com"]);
  yield* write("locked.txt", "committed\n");
  yield* git(["add", "."]);
  yield* git(["commit", "-m", "initial"]);
  const tree = (file: string) => git(["ls-tree", "-r", "--name-only", checkpointRef, "--", file]);
  const show = (file: string) => git(["show", `${checkpointRef}:${file}`]);
  return { cwd, driver, write, restrict, tree, show };
});

it.effect.skipIf(cannotLosePermission)(
  "checkpoint capture keeps the indexed version of files it cannot read",
  () =>
    Effect.gen(function* () {
      const { cwd, driver, write, restrict, tree, show } = yield* makeRepository;
      yield* write("locked.txt", "changed\n");
      yield* write("secret.txt", "untracked\n");
      yield* write("new.txt", "new\n");
      yield* restrict("locked.txt", 0, 0o644);
      yield* restrict("secret.txt", 0, 0o644);

      yield* driver.checkpoints.captureCheckpoint({ cwd, checkpointRef });

      assert.strictEqual((yield* show("new.txt")).stdout, "new\n");
      assert.strictEqual((yield* show("locked.txt")).stdout, "committed\n");
      assert.strictEqual((yield* tree("secret.txt")).stdout, "");
    }).pipe(Effect.provide(layer)),
);

it.effect.skipIf(cannotLosePermission)(
  "checkpoint capture leaves out directories it may list but not enter",
  () =>
    Effect.gen(function* () {
      const { cwd, driver, write, restrict, tree, show } = yield* makeRepository;
      yield* write("tasks/one/variants/copy.gz", "one\n");
      yield* write("tasks/two/variants/copy.gz", "two\n");
      yield* write("tasks/two/kept.txt", "kept\n");
      yield* write("new.txt", "new\n");
      yield* restrict("tasks/one/variants", 0o644, 0o755);
      yield* restrict("tasks/two/variants", 0o644, 0o755);

      yield* driver.checkpoints.captureCheckpoint({ cwd, checkpointRef });

      assert.strictEqual((yield* show("new.txt")).stdout, "new\n");
      assert.strictEqual((yield* show("tasks/two/kept.txt")).stdout, "kept\n");
      assert.strictEqual((yield* tree("tasks/one/variants")).stdout, "");
      assert.strictEqual((yield* tree("tasks/two/variants")).stdout, "");
    }).pipe(Effect.provide(layer)),
);
