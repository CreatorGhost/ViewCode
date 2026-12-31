import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { secretsManagerDriver, vaultDriver } from "./driver.ts";

const encoder = new TextEncoder();

type CliResult = {
  readonly stdout?: string;
  readonly stderr?: string;
  readonly code?: number;
  readonly hang?: boolean;
  readonly delay?: Duration.Input;
};

function fakeCli(answer: (args: ReadonlyArray<string>) => CliResult) {
  const invocations: Array<ReadonlyArray<string>> = [];
  const spawned = Deferred.makeUnsafe<void>();
  const layer = Layer.mergeAll(
    Layer.succeed(
      ChildProcessSpawner.ChildProcessSpawner,
      ChildProcessSpawner.make((command) =>
        Effect.sync(() => {
          const { args } = command as unknown as { readonly args: ReadonlyArray<string> };
          invocations.push(args);
          Deferred.doneUnsafe(spawned, Effect.void);
          const result = answer(args);
          const exitCode = result.hang
            ? Effect.never
            : Effect.sleep(result.delay ?? 0).pipe(
                Effect.as(ChildProcessSpawner.ExitCode(result.code ?? 0)),
              );
          return ChildProcessSpawner.makeHandle({
            pid: ChildProcessSpawner.ProcessId(1),
            exitCode,
            exitStatus: Effect.map(exitCode, (code) => ({ _tag: "Exited", code })),
            isRunning: Effect.succeed(false),
            kill: () => Effect.void,
            unref: Effect.succeed(Effect.void),
            stdin: Sink.drain,
            stdout: Stream.make(encoder.encode(result.stdout ?? "")),
            stderr: Stream.make(encoder.encode(result.stderr ?? "")),
            all: Stream.empty,
            getInputFd: () => Sink.drain,
            getOutputFd: () => Stream.empty,
          });
        }),
      ),
    ),
    NodeFileSystem.layer,
    NodeCrypto.layer,
  );
  return { layer, invocations, spawned };
}

const SECRET_ID = "be8e0ad8-d545-4017-a55a-b02f014d4158";

describe("Bitwarden Secrets Manager driver", () => {
  it.effect("reads the value of one secret by id", () => {
    const cli = fakeCli(() => ({
      stdout: JSON.stringify({ object: "secret", id: SECRET_ID, key: "OPENAI", value: "sk-live" }),
    }));
    return Effect.gen(function* () {
      assert.deepStrictEqual(yield* secretsManagerDriver.read({}, [`bws://${SECRET_ID}`]), [
        "sk-live",
      ]);
      assert.deepStrictEqual(cli.invocations, [["secret", "get", SECRET_ID, "--output", "json"]]);
    }).pipe(Effect.provide(cli.layer));
  });

  it.effect("accepts a secret wrapped in an array", () => {
    const cli = fakeCli(() => ({ stdout: JSON.stringify([{ value: "sk-live" }]) }));
    return Effect.gen(function* () {
      assert.deepStrictEqual(yield* secretsManagerDriver.read({}, [`bws://${SECRET_ID}`]), [
        "sk-live",
      ]);
    }).pipe(Effect.provide(cli.layer));
  });

  it.effect("reads a refused secret as undefined and keeps reading the rest", () => {
    const cli = fakeCli((args) =>
      args[2] === SECRET_ID
        ? { code: 1, stderr: "Error: [400 Bad Request] Missing access token" }
        : { stdout: JSON.stringify({ value: "sk-b" }) },
    );
    return Effect.gen(function* () {
      const values = yield* secretsManagerDriver.read({}, [
        `bws://${SECRET_ID}`,
        "bws://00000000-0000-0000-0000-000000000001",
      ]);
      assert.deepStrictEqual(values, [undefined, "sk-b"]);
    }).pipe(Effect.provide(cli.layer));
  });

  it.effect("gives up on a CLI that never answers", () => {
    const cli = fakeCli(() => ({ hang: true }));
    return Effect.gen(function* () {
      const reading = yield* secretsManagerDriver
        .read({}, [`bws://${SECRET_ID}`])
        .pipe(Effect.forkChild);
      yield* Deferred.await(cli.spawned);
      yield* TestClock.adjust("1 minute");
      assert.deepStrictEqual(yield* Fiber.join(reading), [undefined]);
    }).pipe(Effect.provide(cli.layer));
  });
});

describe("Bitwarden vault driver", () => {
  it.effect("reads a built-in field without prompting", () => {
    const cli = fakeCli(() => ({ stdout: "hunter2" }));
    return Effect.gen(function* () {
      assert.deepStrictEqual(yield* vaultDriver.read({}, ["bw://GitHub/password"]), ["hunter2"]);
      assert.deepStrictEqual(cli.invocations, [
        ["get", "password", "GitHub", "--raw", "--nointeraction"],
      ]);
    }).pipe(Effect.provide(cli.layer));
  });

  it.effect("reads a custom field from the item", () => {
    const cli = fakeCli(() => ({
      stdout: JSON.stringify({
        id: "16b15b89-65b3-4639-ad2a-95052a6d8f66",
        fields: [
          { name: "Other", value: "no" },
          { name: "API key", value: "sk-custom" },
        ],
      }),
    }));
    return Effect.gen(function* () {
      assert.deepStrictEqual(yield* vaultDriver.read({}, ["bw://OpenAI/API key"]), ["sk-custom"]);
      assert.deepStrictEqual(cli.invocations, [
        ["get", "item", "OpenAI", "--raw", "--nointeraction"],
      ]);
    }).pipe(Effect.provide(cli.layer));
  });

  it.effect("reads a locked vault or a missing field as undefined", () => {
    const cli = fakeCli((args) =>
      args[1] === "password"
        ? { code: 1, stderr: "Vault is locked." }
        : { stdout: JSON.stringify({ fields: null }) },
    );
    return Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* vaultDriver.read({}, ["bw://GitHub/password", "bw://GitHub/Missing"]),
        [undefined, undefined],
      );
    }).pipe(Effect.provide(cli.layer));
  });
});
