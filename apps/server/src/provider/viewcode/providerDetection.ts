import type { DetectedProvider } from "@t3tools/contracts/providerChoice";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceConfig,
} from "@t3tools/contracts/providerInstance";
import type { ServerSettings } from "@t3tools/contracts/settings";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { SpawnExecutableResolution } from "@t3tools/shared/shell";
import { mergeProviderInstanceEnvironment } from "@t3tools/provider-core/server/instanceEnvironment";
import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AntigravityInstallation from "../AntigravityInstallation.ts";
import { resolveCommandCodeBinary } from "../commandCodeCli.ts";
import type { CursorRuntime } from "@t3tools/provider-cursor/settings";
import { effectiveCursorRuntime, findCursorAgentExecutable } from "./cursorRuntime.ts";

const COMMANDS: Readonly<Record<string, string | undefined>> = {
  codex: "codex",
  claudeAgent: "claude",
  cursor: "",
  grok: "grok",
  opencode: "opencode",
  githubCopilot: "copilot",
  antigravity: "",
  pi: "pi",
  muse: "muse",
  commandCode: "cmd",
  droid: "droid",
  devin: "devin",
};

/**
 * Where an instance's executable is, by an uncached filesystem lookup only: the configured path,
 * else the driver's command on PATH with the instance's environment. Never spawns. `undefined`
 * when the instance runs no executable of its own to look up (Cursor's SDK runtime, remote
 * OpenCode, managed Codex) or there is no way to look (an unknown driver, Antigravity without its
 * installation service).
 */
export const resolveInstanceExecutable = Effect.fn("ViewCode.resolveInstanceExecutable")(function* (
  driver: ProviderDriverKind,
  entry: ProviderInstanceConfig | undefined,
) {
  const defaultCommand = Object.hasOwn(COMMANDS, driver) ? COMMANDS[driver] : undefined;
  if (defaultCommand === undefined) return undefined;
  const platform = yield* HostProcess.Platform;
  const home = yield* HostProcess.HomeDirectory;
  const hostEnv = yield* HostProcess.Environment;
  const resolve = yield* SpawnExecutableResolution;
  const config =
    entry?.driver === driver && typeof entry.config === "object" && entry.config !== null
      ? (entry.config as {
          readonly binaryPath?: unknown;
          readonly serverUrl?: unknown;
          readonly setupMode?: unknown;
          readonly runtime?: unknown;
        })
      : {};
  // Managed Codex runs the copy ViewCode installs itself, not one on PATH.
  if (driver === "codex" && config.setupMode === "managed") return undefined;
  const env = yield* mergeProviderInstanceEnvironment(entry?.environment, hostEnv);
  const configured = typeof config.binaryPath === "string" ? config.binaryPath.trim() : "";
  if (driver === "antigravity") {
    const antigravity = yield* Effect.serviceOption(
      AntigravityInstallation.AntigravityInstallation,
    );
    if (Option.isNone(antigravity)) return undefined;
    return yield* antigravity.value.resolve(configured, env).pipe(
      Effect.map((executable): string | null => executable.executablePath),
      Effect.orElseSucceed(() => null),
    );
  }
  // Cursor's SDK runtime is bundled; its cursor-agent runtime runs the CLI.
  if (driver === "cursor") {
    const runtime: CursorRuntime | undefined =
      config.runtime === "sdk" || config.runtime === "cursor-agent" ? config.runtime : undefined;
    const settings = {
      ...(configured ? { binaryPath: configured } : {}),
      ...(runtime ? { runtime } : {}),
    };
    if ((yield* effectiveCursorRuntime(settings, env)) === "sdk") return undefined;
    return (yield* findCursorAgentExecutable(settings, env)) ?? null;
  }
  // Remote OpenCode needs no local executable.
  if (driver === "opencode" && typeof config.serverUrl === "string" && config.serverUrl.trim()) {
    return undefined;
  }
  const command = expandHomePath(
    driver === "commandCode"
      ? resolveCommandCodeBinary(configured, platform)
      : configured || defaultCommand,
    home,
  );
  if (!command) return null;
  return (yield* Effect.promise(async () => resolve(command, platform, env))) ?? null;
});

/** First-run discovery only reads executable files. It must never probe a disabled provider. */
export const detectProviders = Effect.fn("ViewCode.detectProviders")(function* (
  settings: ServerSettings,
) {
  return yield* Effect.forEach(
    Object.keys(COMMANDS),
    (name) =>
      Effect.gen(function* () {
        const driver = ProviderDriverKind.make(name);
        const path = yield* resolveInstanceExecutable(
          driver,
          settings.providerInstances[ProviderInstanceId.make(name)],
        );
        return {
          driver,
          path: path ?? null,
          installed: path === undefined ? driver !== "antigravity" : path !== null,
        } satisfies DetectedProvider;
      }),
    { concurrency: "unbounded" },
  );
});
