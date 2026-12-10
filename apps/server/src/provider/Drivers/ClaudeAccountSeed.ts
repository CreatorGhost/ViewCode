import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as HostProcess from "@t3tools/shared/HostProcess";

type JsonObject = { readonly [key: string]: unknown };

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Adds what `source` has and `target` lacks, key by key; never replaces a value `target` set. */
export function mergeMissing(target: unknown, source: unknown): unknown {
  if (!isObject(source)) return target === undefined ? source : target;
  if (target === undefined) return source;
  if (!isObject(target)) return target;
  const merged: Record<string, unknown> = { ...target };
  for (const [key, value] of Object.entries(source)) {
    merged[key] = mergeMissing(target[key], value);
  }
  return merged;
}

/** The main `.claude.json` holds logins and per-project state; an account takes only its MCP servers. */
export function mergeMissingMcpServers(target: unknown, source: unknown): unknown {
  const servers = isObject(source) ? source.mcpServers : undefined;
  if (!isObject(servers)) return target;
  const base = isObject(target) ? target : {};
  return { ...base, mcpServers: mergeMissing(base.mcpServers, servers) };
}

const JsonFile = Schema.fromJsonString(Schema.Unknown);
const decodeJsonFile = Schema.decodeUnknownOption(JsonFile);
const encodeJsonFile = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Fills an account's own CLAUDE_CONFIG_DIR with what the main Claude Code setup has and it lacks:
 * settings, MCP servers and the installed-plugin index. Never copies logins or replaces a value.
 */
export const seedClaudeAccountHome = Effect.fn("seedClaudeAccountHome")(function* (
  accountHome: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* HostProcess.HomeDirectory;
  // Only folders ViewCode made for an account; a directory the user picked keeps its own setup.
  if (!accountHome.split(/[\\/]/).includes("provider-accounts")) return;
  const mainHome = path.join(home, ".claude");
  if (path.resolve(accountHome) === path.resolve(mainHome)) return;

  const readJson = (file: string) =>
    fileSystem.readFileString(file).pipe(
      Effect.map((text) => Option.getOrUndefined(decodeJsonFile(text))),
      Effect.orElseSucceed(() => undefined),
    );
  const seed = Effect.fnUntraced(function* (
    from: string,
    to: string,
    merge: (target: unknown, source: unknown) => unknown,
  ) {
    const source = yield* readJson(from);
    if (source === undefined) return;
    const exists = yield* fileSystem.exists(to).pipe(Effect.orElseSucceed(() => false));
    const target = exists ? yield* readJson(to) : undefined;
    // A file that exists but does not parse is being written or is the user's to fix: leave it.
    if (exists && target === undefined) return;
    const next = merge(target, source);
    if (JSON.stringify(next) === JSON.stringify(target)) return;
    yield* fileSystem.makeDirectory(path.dirname(to), { recursive: true });
    yield* fileSystem.writeFileString(to, encodeJsonFile(next));
  });

  yield* Effect.all(
    [
      seed(
        path.join(mainHome, "settings.json"),
        path.join(accountHome, "settings.json"),
        mergeMissing,
      ),
      seed(
        path.join(home, ".claude.json"),
        path.join(accountHome, ".claude.json"),
        mergeMissingMcpServers,
      ),
      seed(
        path.join(mainHome, "plugins", "installed_plugins.json"),
        path.join(accountHome, "plugins", "installed_plugins.json"),
        mergeMissing,
      ),
      seed(
        path.join(mainHome, "plugins", "known_marketplaces.json"),
        path.join(accountHome, "plugins", "known_marketplaces.json"),
        mergeMissing,
      ),
    ],
    { discard: true },
  ).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("Could not copy the main Claude setup into an account", cause),
    ),
  );
});
