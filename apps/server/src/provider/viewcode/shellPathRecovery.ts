import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  listLoginShellCandidates,
  mergePathEntries,
  readEnvironmentFromLoginShellAsync,
} from "@t3tools/shared/shell";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

/**
 * The server reads the login shell's PATH once at startup, with a short limit.
 * A shell that is slow right after a reboot misses it, and every command the
 * user installed (provider CLIs, git, gh) then stays invisible until a restart.
 */
const RECOVERY_TIMEOUT_MS = 20_000;
// A provider that is simply not installed must not start a shell on every launch.
const RECOVERY_COOLDOWN_MS = 60_000;

export type ShellPathReader = (shell: string) => Effect.Effect<string | undefined>;

class LoginShellReadError extends Schema.TaggedError<LoginShellReadError>()("LoginShellReadError", {
  cause: Schema.Defect(),
}) {}

const readLoginShellPath: ShellPathReader = (shell) =>
  Effect.tryPromise({
    try: (signal) =>
      readEnvironmentFromLoginShellAsync(shell, ["PATH"], {
        timeoutMs: RECOVERY_TIMEOUT_MS,
        signal,
      }),
    catch: (cause) => new LoginShellReadError({ cause }),
  }).pipe(
    Effect.map((environment) => environment.PATH),
    Effect.orElseSucceed(() => undefined),
  );

/**
 * Builds `recover`: re-reads the login shell's PATH into the host environment
 * and reports whether PATH gained anything. Callers share one read, and a read
 * is not repeated within the cooldown.
 */
export const makeShellPathRecovery = (read: ShellPathReader = readLoginShellPath) => {
  const lock = Semaphore.makeUnsafe(1);
  let lastAttemptAt: number | undefined;
  return lock.withPermits(1)(
    Effect.gen(function* () {
      const platform = yield* HostProcess.Platform;
      if (platform !== "darwin" && platform !== "linux") return false;
      const now = yield* Clock.currentTimeMillis;
      if (lastAttemptAt !== undefined && now - lastAttemptAt < RECOVERY_COOLDOWN_MS) return false;
      lastAttemptAt = now;
      const env = yield* HostProcess.Environment;
      for (const shell of listLoginShellCandidates(platform, env.SHELL)) {
        const shellPath = yield* read(shell);
        if (shellPath === undefined) continue;
        const merged = mergePathEntries(shellPath, env.PATH, platform);
        if (merged === undefined || merged === env.PATH) return false;
        env.PATH = merged;
        yield* Effect.logInfo("PATH re-read from the login shell after a command was not found.");
        return true;
      }
      return false;
    }),
  );
};

/** One recovery for the whole server, so every provider shares the read and the cooldown. */
export const ShellPathRecovery = Context.Reference<Effect.Effect<boolean>>(
  "viewcode/provider/ShellPathRecovery",
  { defaultValue: () => makeShellPathRecovery() },
);

/**
 * Checks again after a PATH recovery before reporting an executable missing.
 * `recovered` runs when the retry finds it, to clear a stale "not found" status.
 */
export const missingAfterPathRecovery = (
  missing: Effect.Effect<boolean>,
  recovered: Effect.Effect<void> = Effect.void,
): Effect.Effect<boolean> =>
  Effect.flatMap(missing, (isMissing) =>
    isMissing
      ? Effect.flatMap(ShellPathRecovery, (recover) =>
          Effect.flatMap(recover, (changed) =>
            changed
              ? Effect.tap(missing, (stillMissing) => (stillMissing ? Effect.void : recovered))
              : Effect.succeed(true),
          ),
        )
      : Effect.succeed(false),
  );
