import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as ServerConfig from "../config.ts";
import { ensureBrowserCliShim } from "../browserCli/BrowserCliShim.ts";
import { computerUseScreenshotsDir } from "../computerUse/computerUsePolicy.ts";
import { ensureComputerUseShim } from "../computerUse/ComputerUseShim.ts";
import * as ServerSettings from "../serverSettings.ts";
import { ensureReviewCliShim } from "../reviewCli/ReviewCliShim.ts";
import { REVIEW_CLI_ROUTE_PATH } from "../reviewCli/reviewCliProtocol.ts";
import * as SynchronizedRef from "effect/SynchronizedRef";
import * as HttpServer from "effect/http/HttpServer";
import * as NetAddress from "effect/net/NetAddress";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as McpInvocationContext from "./McpInvocationContext.ts";
import * as McpProviderSession from "@t3tools/provider-core/server/mcpSession";
import { resolveMcpStdioBridgeLaunch } from "./McpStdioBridgeLaunch.ts";
import { routineSpan } from "@t3tools/shared/observability";
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";

export interface McpCredentialRequest {
  readonly threadId: ThreadId;
  readonly providerInstanceId: ProviderInstanceId;
  /** False omits the preview capability wherever the token is honored. Defaults to full access. */
  readonly browserToolsAvailable?: boolean;
  readonly capabilities?: ReadonlySet<McpInvocationContext.McpCapability>;
  readonly subagent?: boolean;
}

export interface McpIssuedCredential {
  readonly config: McpProviderSession.McpProviderSessionConfig;
}

export interface McpSessionRegistryShape {
  readonly computerAvailable?: Effect.Effect<boolean>;
  readonly issue: (request: McpCredentialRequest) => Effect.Effect<McpIssuedCredential>;
  readonly resolve: (
    rawToken: string,
  ) => Effect.Effect<McpInvocationContext.McpThreadInvocationScope | undefined>;
  readonly touch: (threadId: ThreadId) => Effect.Effect<void>;
  readonly revokeProviderSession: (providerSessionId: string) => Effect.Effect<void>;
  readonly revokeThread: (threadId: ThreadId) => Effect.Effect<void>;
  readonly revokeAll: Effect.Effect<void>;
}

export class McpSessionRegistry extends Context.Service<
  McpSessionRegistry,
  McpSessionRegistryShape
>()("t3/mcp/McpSessionRegistry") {}

interface AliveMark {
  readonly wallMs: number;
  readonly monotonicMs: number;
}

interface CredentialRecord {
  readonly tokenHash: string;
  readonly scope: McpInvocationContext.McpThreadInvocationScope;
  readonly lastAlive: AliveMark;
  /** Set when a request finds the token idle; only `touch` clears it, whatever the clocks do. */
  readonly expired: boolean;
}

interface RegistryState {
  readonly records: ReadonlyMap<string, CredentialRecord>;
}

export interface McpSessionRegistryOptions {
  readonly livenessWindowMs?: number;
  /** Drives both the wall and monotonic readings. */
  readonly now?: () => number;
}

/**
 * `/mcp` is outside environment auth, so idle tokens stop authenticating.
 * Keep expired records until explicit revocation: a trusted provider turn can
 * refresh the token its subprocess still holds; MCP requests cannot.
 */
const DEFAULT_LIVENESS_WINDOW_MS = 24 * 60 * 60 * 1_000;

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const tokenFromBytes = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");

// The larger elapsed reading wins: stepping the wall clock back cannot extend a token,
// and wall time that passes while the host sleeps still counts.
const idleMs = (since: AliveMark, now: AliveMark): number =>
  Math.max(now.wallMs - since.wallMs, now.monotonicMs - since.monotonicMs);

const latestAliveMark = (previous: AliveMark, next: AliveMark): AliveMark => ({
  wallMs: next.wallMs,
  monotonicMs: Math.max(previous.monotonicMs, next.monotonicMs),
});

const getHttpMcpEndpointHost = (address: NetAddress.IpAddress): string =>
  NetAddress.isUnspecified(address)
    ? "127.0.0.1"
    : NetAddress.formatUrlHostString(NetAddress.formatIp(address));

const makeWithOptions = Effect.fn("McpSessionRegistry.make")(function* (
  options: McpSessionRegistryOptions = {},
) {
  const random = yield* SecureRandom.SecureRandom;
  const digest = yield* Digest.Digest;
  const fs = yield* FileSystem.FileSystem;
  const platform = yield* HostProcessPlatform;
  const path = yield* Path.Path;
  const environment = yield* ServerEnvironment.ServerEnvironment;
  const environmentId = yield* environment.getEnvironmentId;
  const httpServer = yield* HttpServer.HttpServer;
  const state = yield* SynchronizedRef.make<RegistryState>({ records: new Map() });
  const { now } = options;
  const currentAliveMark: Effect.Effect<AliveMark> = now
    ? Effect.sync(() => {
        const timestamp = now();
        return { wallMs: timestamp, monotonicMs: timestamp };
      })
    : Effect.all({
        wallMs: Clock.currentTimeMillis,
        monotonicMs: Clock.monotonicTimeNanos.pipe(
          Effect.map((nanos) => Number(nanos / 1_000_000n)),
        ),
      });
  const livenessWindowMs = options.livenessWindowMs ?? DEFAULT_LIVENESS_WINDOW_MS;
  const httpOrigin = NetAddress.isInetAddress(httpServer.address)
    ? `http://${getHttpMcpEndpointHost(httpServer.address.address)}:${httpServer.address.port}`
    : "http://127.0.0.1";
  const endpoint =
    httpServer.address._tag === "UnixPathAddress"
      ? `unix:${httpServer.address.path}`
      : `${httpOrigin}/mcp`;
  const stdioBridge =
    httpServer.address._tag === "UnixPathAddress"
      ? yield* resolveMcpStdioBridgeLaunch({ socketPath: httpServer.address.path })
      : undefined;
  const browserEndpoint =
    httpServer.address._tag === "UnixPathAddress"
      ? `unix:${httpServer.address.path}`
      : `${httpOrigin}/api/browser`;
  const reviewEndpoint =
    httpServer.address._tag === "UnixPathAddress"
      ? `unix:${httpServer.address.path}`
      : `${httpOrigin}${REVIEW_CLI_ROUTE_PATH}`;
  const config = yield* Effect.serviceOption(ServerConfig.ServerConfig);
  const settings = yield* Effect.serviceOption(ServerSettings.ServerSettingsService);
  const browserCliShimDir = Option.isSome(config)
    ? yield* ensureBrowserCliShim({ stateDir: config.value.stateDir }).pipe(
        Effect.orElseSucceed(() => undefined),
      )
    : undefined;
  const reviewCliShimDir = Option.isSome(config)
    ? yield* ensureReviewCliShim({ stateDir: config.value.stateDir }).pipe(
        Effect.orElseSucceed(() => undefined),
      )
    : undefined;

  const hashToken = (token: string) =>
    digest
      .digest(Digest.sha256, new TextEncoder().encode(token))
      .pipe(Effect.map(bytesToHex), Effect.orDie);

  const computerShimDirectory = Effect.gen(function* () {
    const enabled =
      Option.isSome(settings) &&
      (yield* settings.value.getSettings.pipe(
        Effect.map((value) => value.computerUse !== "off"),
        Effect.orElseSucceed(() => false),
      ));
    return enabled && Option.isSome(config)
      ? yield* ensureComputerUseShim({ stateDir: config.value.stateDir }).pipe(
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
          Effect.orElseSucceed(() => undefined),
        )
      : undefined;
  });

  const issue: McpSessionRegistryShape["issue"] = Effect.fn("McpSessionRegistry.issue")(
    function* (request) {
      yield* Effect.annotateCurrentSpan({
        threadId: request.threadId,
        providerInstanceId: request.providerInstanceId,
        transport: stdioBridge ? "stdio" : "http",
      });
      const issuedAlive = yield* currentAliveMark;
      const providerSessionId = yield* random.uuidV4();
      const rawToken = yield* random.randomBytes(32).pipe(Effect.map(tokenFromBytes), Effect.orDie);
      const tokenHash = yield* hashToken(rawToken);
      const browserToolsAvailable = request.browserToolsAvailable ?? true;
      const computerShimDir = yield* computerShimDirectory;
      const computerEndpoint =
        httpServer.address._tag === "UnixPathAddress"
          ? `unix:${httpServer.address.path}`
          : `${httpOrigin}/api/computer-use`;
      const scope: McpInvocationContext.McpThreadInvocationScope = {
        environmentId,
        requestNamespace: providerSessionId,
        thread: {
          threadId: ThreadId.make(request.threadId),
          providerSessionId,
          providerInstanceId: ProviderInstanceId.make(request.providerInstanceId),
          subagent: request.subagent === true,
        },
        client: undefined,
        capabilities: new Set<McpInvocationContext.McpCapability>([
          "orchestration",
          "agents",
          "worktree",
          "pull-requests",
          "issues",
          ...(computerShimDir === undefined ? [] : (["computer"] as const)),
          ...[
            ...(request.capabilities ?? (browserToolsAvailable ? (["preview"] as const) : [])),
          ].filter(
            (capability) =>
              (capability !== "computer" || computerShimDir !== undefined) &&
              (capability !== "preview" || browserToolsAvailable),
          ),
        ]),
        issuedAt: issuedAlive.wallMs,
      };
      yield* SynchronizedRef.update(state, ({ records }) => {
        const next = new Map(records);
        next.set(tokenHash, { tokenHash, scope, lastAlive: issuedAlive, expired: false });
        return { records: next };
      });
      return {
        config: {
          environmentId,
          threadId: scope.thread.threadId,
          providerSessionId,
          providerInstanceId: scope.thread.providerInstanceId,
          endpoint,
          ...(stdioBridge === undefined
            ? {}
            : {
                stdio: {
                  ...stdioBridge,
                  env: { ...stdioBridge.env, T3_MCP_BEARER_TOKEN: rawToken },
                },
              }),
          browserEndpoint,
          cliPathSeparator: platform === "win32" ? ";" : ":",
          ...(browserCliShimDir === undefined ? {} : { browserCliShimDir }),
          reviewEndpoint,
          computerUseEndpoint: computerEndpoint,
          ...(reviewCliShimDir === undefined ? {} : { reviewCliShimDir }),
          authorizationHeader: `Bearer ${rawToken}`,
          ...(computerShimDir === undefined
            ? {}
            : {
                agentDeviceEnvironment: {
                  VIEWCODE_COMPUTER_ENDPOINT: computerEndpoint,
                  VIEWCODE_COMPUTER_AUTH: `Bearer ${rawToken}`,
                  VIEWCODE_COMPUTER_CLI: path.join(computerShimDir, "viewcode-computer"),
                  ...(Option.isSome(config)
                    ? {
                        VIEWCODE_COMPUTER_SCREENSHOTS_DIR: computerUseScreenshotsDir(
                          config.value.stateDir,
                          request.threadId,
                          path.join,
                        ),
                      }
                    : {}),
                  PATH: computerShimDir,
                  PATH_SEPARATOR: platform === "win32" ? ";" : ":",
                },
              }),
          browserToolsAvailable: scope.capabilities.has("preview"),
          capabilities: scope.capabilities,
        },
      };
    },
  );

  const resolve: McpSessionRegistryShape["resolve"] = Effect.fn("McpSessionRegistry.resolve", {
    attributes: routineSpan,
  })(function* (rawToken) {
    if (rawToken.length === 0) return undefined;
    const tokenHash = yield* hashToken(rawToken);
    return yield* SynchronizedRef.modifyEffect(state, ({ records }) =>
      Effect.gen(function* () {
        const record = records.get(tokenHash);
        if (!record || record.expired) return [undefined, { records }] as const;
        const alive = yield* currentAliveMark;
        if (idleMs(record.lastAlive, alive) > livenessWindowMs) {
          const next = new Map(records);
          next.set(tokenHash, { ...record, expired: true });
          return [undefined, { records: next }] as const;
        }
        const next = new Map(records);
        next.set(tokenHash, { ...record, lastAlive: latestAliveMark(record.lastAlive, alive) });
        return [record.scope, { records: next }] as const;
      }),
    );
  });

  const touch: McpSessionRegistryShape["touch"] = Effect.fn("McpSessionRegistry.touch")(
    function* (threadId) {
      yield* SynchronizedRef.updateEffect(state, ({ records }) =>
        Effect.gen(function* () {
          const alive = yield* currentAliveMark;
          const next = new Map(records);
          for (const [tokenHash, record] of records) {
            if (record.scope.thread.threadId === threadId) {
              next.set(tokenHash, {
                ...record,
                lastAlive: latestAliveMark(record.lastAlive, alive),
                expired: false,
              });
            }
          }
          return { records: next };
        }),
      );
    },
  );

  const revokeWhere = (predicate: (record: CredentialRecord) => boolean) =>
    SynchronizedRef.update(state, ({ records }) => ({
      records: new Map(Array.from(records).filter(([, record]) => !predicate(record))),
    }));

  return McpSessionRegistry.of({
    computerAvailable: computerShimDirectory.pipe(
      Effect.map((directory) => directory !== undefined),
    ),
    issue,
    resolve,
    touch,
    revokeProviderSession: Effect.fn("McpSessionRegistry.revokeProviderSession")(
      function* (providerSessionId) {
        yield* revokeWhere((record) => record.scope.thread.providerSessionId === providerSessionId);
      },
    ),
    revokeThread: Effect.fn("McpSessionRegistry.revokeThread")(function* (threadId) {
      yield* Effect.annotateCurrentSpan({ threadId });
      yield* revokeWhere((record) => record.scope.thread.threadId === threadId);
    }),
    revokeAll: SynchronizedRef.set(state, { records: new Map() }),
  });
});

let activeMcpSessionRegistry: McpSessionRegistryShape | undefined;

const make = Effect.gen(function* () {
  // ViewCode: the agents' CLI shims read these when a session registers; both stay optional so
  // a registry built without them (tests, tools) registers sessions without the shims.
  const settings = yield* Effect.serviceOption(ServerSettings.ServerSettingsService);
  const config = yield* Effect.serviceOption(ServerConfig.ServerConfig);
  const registry = makeWithOptions().pipe(
    (effect) =>
      Option.isSome(settings)
        ? Effect.provideService(effect, ServerSettings.ServerSettingsService, settings.value)
        : effect,
    (effect) =>
      Option.isSome(config)
        ? Effect.provideService(effect, ServerConfig.ServerConfig, config.value)
        : effect,
  );
  return yield* Effect.acquireRelease(
    registry.pipe(
      Effect.tap((registry) =>
        Effect.sync(() => {
          activeMcpSessionRegistry = registry;
        }),
      ),
    ),
    (registry) =>
      Effect.sync(() => {
        if (activeMcpSessionRegistry === registry) {
          activeMcpSessionRegistry = undefined;
        }
      }),
  );
});

export const layer = Layer.effect(McpSessionRegistry, make);

export const touchActiveMcpThread = (threadId: ThreadId): Effect.Effect<void> =>
  activeMcpSessionRegistry ? activeMcpSessionRegistry.touch(threadId) : Effect.void;

export const __testing = {
  make: makeWithOptions,
};
