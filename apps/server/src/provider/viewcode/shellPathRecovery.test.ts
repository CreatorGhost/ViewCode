import { assert, describe, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import {
  makeShellPathRecovery,
  missingAfterPathRecovery,
  ShellPathRecovery,
} from "./shellPathRecovery.ts";

const hostWith =
  (env: NodeJS.ProcessEnv, platform: NodeJS.Platform = "darwin") =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(HostProcess.Platform, platform),
    );

describe("makeShellPathRecovery", () => {
  it.effect("adds what the login shell has and keeps what the server already had", () =>
    Effect.gen(function* () {
      const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", PATH: "/usr/bin:/bin" };
      const recover = makeShellPathRecovery(() => Effect.succeed("/Users/me/.local/bin:/usr/bin"));

      assert.isTrue(yield* recover.pipe(hostWith(env)));
      assert.strictEqual(env.PATH, "/Users/me/.local/bin:/usr/bin:/bin");
    }),
  );

  it.effect("reads the shell once however many launches miss, until the cooldown passes", () =>
    Effect.gen(function* () {
      const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", PATH: "/usr/bin" };
      let reads = 0;
      const recover = makeShellPathRecovery(() =>
        Effect.sync(() => {
          reads += 1;
          return "/usr/bin";
        }),
      ).pipe(hostWith(env));

      assert.deepStrictEqual(
        yield* Effect.all([recover, recover, recover], { concurrency: "unbounded" }),
        [false, false, false],
      );
      assert.strictEqual(reads, 1);
      yield* TestClock.adjust("59 seconds");
      yield* recover;
      assert.strictEqual(reads, 1);
      yield* TestClock.adjust("1 second");
      yield* recover;
      assert.strictEqual(reads, 2);
    }),
  );

  it.effect("leaves PATH alone when the shell cannot be read", () =>
    Effect.gen(function* () {
      const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", PATH: "/usr/bin" };
      const recover = makeShellPathRecovery(() => Effect.succeed(undefined));

      assert.isFalse(yield* recover.pipe(hostWith(env)));
      assert.strictEqual(env.PATH, "/usr/bin");
    }),
  );
});

describe("missingAfterPathRecovery", () => {
  const withRecovery =
    (recover: Effect.Effect<boolean>) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.provideService(effect, ShellPathRecovery, recover);

  it.effect("finds the executable after PATH is recovered and reports the recovery", () =>
    Effect.gen(function* () {
      let pathFixed = false;
      let reported = 0;
      const missing = Effect.sync(() => !pathFixed);
      const recover = Effect.sync(() => {
        pathFixed = true;
        return true;
      });

      const result = yield* missingAfterPathRecovery(
        missing,
        Effect.sync(() => {
          reported += 1;
        }),
      ).pipe(withRecovery(recover));

      assert.isFalse(result);
      assert.strictEqual(reported, 1);
    }),
  );

  it.effect("still reports a provider that is really not installed", () =>
    Effect.gen(function* () {
      const changed = yield* missingAfterPathRecovery(Effect.succeed(true)).pipe(
        withRecovery(Effect.succeed(true)),
      );
      const unchanged = yield* missingAfterPathRecovery(Effect.succeed(true)).pipe(
        withRecovery(Effect.succeed(false)),
      );
      assert.isTrue(changed);
      assert.isTrue(unchanged);
    }),
  );

  it.effect("does not read the shell when the executable is found", () =>
    Effect.gen(function* () {
      let recoveries = 0;
      const result = yield* missingAfterPathRecovery(Effect.succeed(false)).pipe(
        withRecovery(
          Effect.sync(() => {
            recoveries += 1;
            return true;
          }),
        ),
      );
      assert.isFalse(result);
      assert.strictEqual(recoveries, 0);
    }),
  );
});
