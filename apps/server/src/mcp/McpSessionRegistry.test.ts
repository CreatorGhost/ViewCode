import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Layer from "effect/Layer";
import { expect, it } from "@effect/vitest";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Effect from "effect/Effect";
import * as HttpServer from "effect/http/HttpServer";
import * as NetAddress from "effect/net/NetAddress";
import * as TestClock from "effect/testing/TestClock";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as ServerConfig from "../config.ts";
import * as McpSessionRegistry from "./McpSessionRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Schema from "effect/Schema";
import * as Tracer from "effect/Tracer";

const environmentId = EnvironmentId.make("environment-1");
const encodeUnknownJson = Schema.encodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
const makeFakeHttpServer = (hostname: string, port = 43123) =>
  HttpServer.HttpServer.of({
    address: NetAddress.inetAddressFromIpStringUnsafe(hostname, port),
    serve: (() => Effect.void) as HttpServer.HttpServer["Service"]["serve"],
  });
const fakeHttpServer = makeFakeHttpServer("127.0.0.1");
const fakeEnvironment = ServerEnvironment.ServerEnvironment.of({
  getEnvironmentId: Effect.succeed(environmentId),
  getDescriptor: Effect.die("unused"),
});

// Without `now`, the registry reads the Effect Clock (TestClock in these tests).
const makeRegistry = (now: (() => number) | undefined, httpServer = fakeHttpServer) =>
  McpSessionRegistry.__testing
    .make({
      ...(now ? { now } : {}),
      livenessWindowMs: 100,
    })
    .pipe(
      Effect.provideService(HttpServer.HttpServer, httpServer),
      Effect.provideService(ServerEnvironment.ServerEnvironment, fakeEnvironment),
      Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
    );

it.effect("production registry follows settings when issuing computer grants", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const registry = yield* McpSessionRegistry.McpSessionRegistry;
      const settings = yield* ServerSettings.ServerSettingsService;
      const config = yield* ServerConfig.ServerConfig;
      const threadId = ThreadId.make("production-computer-settings");
      const issue = registry.issue({
        threadId,
        providerInstanceId: ProviderInstanceId.make("codex"),
      });

      expect(yield* registry.computerAvailable!).toBe(false);
      expect((yield* issue).config.capabilities?.has("computer")).toBe(false);
      yield* settings.updateSettings({ computerUse: "observe" });
      expect(yield* registry.computerAvailable!).toBe(true);
      const observed = yield* issue;
      expect(observed.config.capabilities?.has("computer")).toBe(true);
      expect(observed.config.agentDeviceEnvironment?.VIEWCODE_COMPUTER_CLI).toContain(
        config.stateDir,
      );
      expect(observed.config.agentDeviceEnvironment?.VIEWCODE_COMPUTER_AUTH).toBe(
        observed.config.authorizationHeader,
      );
      yield* settings.updateSettings({ computerUse: "off" });
      expect(yield* registry.computerAvailable!).toBe(false);
      expect((yield* issue).config.capabilities?.has("computer")).toBe(false);
    }).pipe(
      Effect.provide(
        McpSessionRegistry.layer.pipe(
          Layer.provideMerge(
            Layer.mergeAll(
              ServerSettings.layerTest({ computerUse: "off" }),
              ServerConfig.layerTest(process.cwd(), { prefix: "viewcode-computer-registry-" }),
              Layer.succeed(HttpServer.HttpServer, fakeHttpServer),
              Layer.succeed(ServerEnvironment.ServerEnvironment, fakeEnvironment),
            ).pipe(Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))),
          ),
        ),
      ),
    ),
  ),
);

it.effect(
  "withholds computer and browser authority when settings deny them even if requested",
  () =>
    Effect.gen(function* () {
      const registry = yield* makeRegistry(() => 1_000);
      const issued = yield* registry.issue({
        threadId: ThreadId.make("denied-tools"),
        providerInstanceId: ProviderInstanceId.make("codex"),
        browserToolsAvailable: false,
        capabilities: new Set(["computer", "preview"]),
      });
      expect(issued.config.capabilities?.has("computer")).toBe(false);
      expect(issued.config.capabilities?.has("preview")).toBe(false);
      expect(issued.config.agentDeviceEnvironment?.VIEWCODE_COMPUTER_AUTH).toBeUndefined();
    }).pipe(Effect.provide(ServerSettings.layerTest({ computerUse: "off" }))),
);

it.effect(
  "correlates credential lifecycle spans with the thread without exposing the credential",
  () =>
    Effect.gen(function* () {
      const spans: Array<Tracer.Span> = [];
      const tracer = Tracer.make({
        span: (options) => {
          const span = new Tracer.NativeSpan(options);
          spans.push(span);
          return span;
        },
      });
      const registry = yield* makeRegistry(() => 1_000);
      const threadId = ThreadId.make("thread-traced");
      const issued = yield* registry
        .issue({
          threadId,
          providerInstanceId: ProviderInstanceId.make("cursor"),
          capabilities: new Set(["agents"]),
        })
        .pipe(Effect.withTracer(tracer));
      yield* registry.revokeThread(threadId).pipe(Effect.withTracer(tracer));
      for (const name of ["McpSessionRegistry.issue", "McpSessionRegistry.revokeThread"]) {
        const span = spans.find((entry) => entry.name === name);
        expect(span?.attributes.get("threadId")).toBe(threadId);
        expect(encodeUnknownJson([...span!.attributes])).not.toContain(
          issued.config.authorizationHeader,
        );
        expect(encodeUnknownJson([...span!.attributes])).not.toContain(issued.config.endpoint);
      }
      expect(
        spans
          .find((entry) => entry.name === "McpSessionRegistry.issue")
          ?.attributes.get("transport"),
      ).toBe("http");
    }),
);

it.effect("stores only a token hash, resolves the bearer token, and revokes by thread", () =>
  Effect.gen(function* () {
    let timestamp = 1_000;
    const registry = yield* makeRegistry(() => timestamp);
    const threadId = ThreadId.make("thread-1");
    const issued = yield* registry.issue({
      threadId,
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(["preview"]),
    });
    expect(issued.config.endpoint).toBe("http://127.0.0.1:43123/mcp");
    const token = issued.config.authorizationHeader.replace(/^Bearer\s+/, "");
    expect(token.length).toBeGreaterThan(20);

    const resolved = yield* registry.resolve(token);
    expect(resolved?.thread.threadId).toBe(threadId);
    expect(resolved?.capabilities).toEqual(
      new Set(["preview", "agents", "orchestration", "worktree", "pull-requests", "issues"]),
    );

    yield* registry.revokeThread(threadId);
    expect(yield* registry.resolve(token)).toBeUndefined();

    timestamp += 2_000;
  }),
);

it.effect("hands providers the stdio bridge when the server listens on a socket", () =>
  Effect.gen(function* () {
    const socketServer = HttpServer.HttpServer.of({
      address: NetAddress.unixPathAddress("/tmp/t3code-1000/backend.sock"),
      serve: (() => Effect.void) as HttpServer.HttpServer["Service"]["serve"],
    });
    const registry = yield* makeRegistry(() => 1_000, socketServer);
    const issued = yield* registry.issue({
      threadId: ThreadId.make("thread-socket"),
      providerInstanceId: ProviderInstanceId.make("claudeAgent"),
      capabilities: new Set(),
    });
    const token = issued.config.authorizationHeader.replace(/^Bearer\s+/, "");
    const stdio = issued.config.stdio;
    expect(stdio?.command).toBe(process.execPath);
    expect(stdio?.args.slice(-2)).toEqual(["--socket", "/tmp/t3code-1000/backend.sock"]);
    expect(stdio?.args[0]).toMatch(/mcp-stdio-bridge\.(ts|mjs)$/);
    expect(stdio?.env).toEqual({ ELECTRON_RUN_AS_NODE: "1", T3_MCP_BEARER_TOKEN: token });
    // The agent CLIs speak HTTP themselves, so they dial the socket directly.
    expect(issued.config.browserEndpoint).toBe("unix:/tmp/t3code-1000/backend.sock");
    expect((yield* registry.resolve(token))?.thread.threadId).toBe("thread-socket");
  }),
);

it.effect("keeps URL-only MCP config when the server has a TCP port", () =>
  Effect.gen(function* () {
    const registry = yield* makeRegistry(() => 1_000);
    const issued = yield* registry.issue({
      threadId: ThreadId.make("thread-tcp"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(),
    });
    expect(issued.config.stdio).toBeUndefined();
  }),
);

it.effect("always grants pull-requests and gates browser and device access independently", () =>
  Effect.gen(function* () {
    const registry = yield* makeRegistry(() => 1_000);
    const withPreview = yield* registry.issue({
      threadId: ThreadId.make("thread-preview"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(["preview"]),
    });
    const withoutPreview = yield* registry.issue({
      threadId: ThreadId.make("thread-no-preview"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(),
    });
    const withDevice = yield* registry.issue({
      threadId: ThreadId.make("thread-device"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(["device"]),
    });
    const capabilitiesOf = (issued: typeof withPreview) =>
      registry
        .resolve(issued.config.authorizationHeader.replace(/^Bearer\s+/, ""))
        .pipe(Effect.map((scope) => [...(scope?.capabilities ?? [])].sort()));

    expect(yield* capabilitiesOf(withPreview)).toEqual([
      "agents",
      "issues",
      "orchestration",
      "preview",
      "pull-requests",
      "worktree",
    ]);
    expect(yield* capabilitiesOf(withoutPreview)).toEqual([
      "agents",
      "issues",
      "orchestration",
      "pull-requests",
      "worktree",
    ]);
    expect(yield* capabilitiesOf(withDevice)).toEqual([
      "agents",
      "device",
      "issues",
      "orchestration",
      "pull-requests",
      "worktree",
    ]);
  }),
);

// regression: #3114 use bound host for MCP endpoint
it.effect("builds MCP endpoints from the bound server host", () =>
  Effect.gen(function* () {
    const cases = [
      ["100.64.0.40", "http://100.64.0.40:43123/mcp"],
      ["0.0.0.0", "http://127.0.0.1:43123/mcp"],
      ["::", "http://127.0.0.1:43123/mcp"],
      ["::1", "http://[::1]:43123/mcp"],
      ["127.0.0.1", "http://127.0.0.1:43123/mcp"],
    ] as const;

    for (const [hostname, expectedEndpoint] of cases) {
      const registry = yield* makeRegistry(() => 1_000, makeFakeHttpServer(hostname));
      const issued = yield* registry.issue({
        threadId: ThreadId.make(`thread-${hostname}`),
        providerInstanceId: ProviderInstanceId.make("codex"),
        capabilities: new Set(["preview"]),
      });
      expect(issued.config.endpoint).toBe(expectedEndpoint);
      expect(issued.config.browserEndpoint).toBe(
        expectedEndpoint.replace(/\/mcp$/, "/api/browser"),
      );
    }
  }),
);

it.effect("expires credentials once their session stops showing signs of life", () =>
  Effect.gen(function* () {
    let timestamp = 1_000;
    const registry = yield* makeRegistry(() => timestamp);
    const issued = yield* registry.issue({
      threadId: ThreadId.make("thread-2"),
      providerInstanceId: ProviderInstanceId.make("claude"),
      capabilities: new Set(["preview"]),
    });
    const token = issued.config.authorizationHeader.replace(/^Bearer\s+/, "");
    timestamp += 101;
    expect(yield* registry.resolve(token)).toBeUndefined();
    // Once a request found it expired, clocks moving back don't bring it back; a provider turn does.
    timestamp = 1_000;
    expect(yield* registry.resolve(token)).toBeUndefined();
    yield* registry.touch(ThreadId.make("thread-2"));
    expect((yield* registry.resolve(token))?.thread.threadId).toBe("thread-2");
  }),
);

it.effect("a backward wall clock step neither extends nor revives credentials", () =>
  Effect.gen(function* () {
    const registry = yield* makeRegistry(undefined);
    const issueToken = (threadId: string) =>
      registry
        .issue({
          threadId: ThreadId.make(threadId),
          providerInstanceId: ProviderInstanceId.make("codex"),
          capabilities: new Set(["preview"]),
        })
        .pipe(Effect.map((issued) => issued.config.authorizationHeader.replace(/^Bearer\s+/, "")));

    yield* TestClock.setTime(10_000);
    const extended = yield* issueToken("thread-extended");
    // setTime backwards moves wall time only; adjust moves both clocks.
    yield* TestClock.setTime(1_000);
    yield* TestClock.adjust(101);
    expect(yield* registry.resolve(extended)).toBeUndefined();

    const revived = yield* issueToken("thread-revived");
    yield* TestClock.adjust(101);
    expect(yield* registry.resolve(revived)).toBeUndefined();
    const active = yield* issueToken("thread-active");
    yield* TestClock.setTime(0);
    expect(yield* registry.resolve(revived)).toBeUndefined();
    expect((yield* registry.resolve(active))?.thread.threadId).toBe("thread-active");
  }),
);

it.effect("does not keep credentials of other threads alive", () =>
  Effect.gen(function* () {
    let timestamp = 1_000;
    const registry = yield* makeRegistry(() => timestamp);
    const issued = yield* registry.issue({
      threadId: ThreadId.make("thread-4"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(["preview"]),
    });
    const token = issued.config.authorizationHeader.replace(/^Bearer\s+/, "");

    timestamp += 99;
    yield* registry.touch(ThreadId.make("thread-unrelated"));
    timestamp += 2;

    expect(yield* registry.resolve(token)).toBeUndefined();
  }),
);

it.effect("only a trusted touch restores an expired token with its original scope", () =>
  Effect.gen(function* () {
    let timestamp = 1_000;
    const registry = yield* makeRegistry(() => timestamp);
    const threadId = ThreadId.make("thread-idle");
    const issued = yield* registry.issue({
      threadId,
      providerInstanceId: ProviderInstanceId.make("claude"),
      capabilities: new Set(["preview"]),
    });
    const token = issued.config.authorizationHeader.replace(/^Bearer\s+/, "");
    const scope = yield* registry.resolve(token);
    expect(scope).toBeDefined();

    timestamp += 101;
    expect(yield* registry.resolve(token)).toBeUndefined();
    const otherThreadId = ThreadId.make("thread-active");
    const other = yield* registry.issue({
      threadId: otherThreadId,
      providerInstanceId: ProviderInstanceId.make("codex"),
      capabilities: new Set(["device"]),
    });
    yield* registry.touch(otherThreadId);
    expect(
      (yield* registry.resolve(other.config.authorizationHeader.replace(/^Bearer\s+/, "")))?.thread
        .threadId,
    ).toBe(otherThreadId);
    expect(yield* registry.resolve("unknown-token")).toBeUndefined();
    expect(yield* registry.resolve(token)).toBeUndefined();

    yield* registry.touch(threadId);
    expect(yield* registry.resolve(token)).toEqual(scope);
    timestamp += 101;
    expect(yield* registry.resolve(token)).toBeUndefined();
  }),
);

it.effect.each(["provider-session", "thread", "all"] as const)(
  "never restores an expired token after %s revocation",
  (revocation) =>
    Effect.gen(function* () {
      let timestamp = 1_000;
      const registry = yield* makeRegistry(() => timestamp);
      const threadId = ThreadId.make("thread-revoked");
      const issued = yield* registry.issue({
        threadId,
        providerInstanceId: ProviderInstanceId.make("codex"),
        capabilities: new Set(["preview"]),
      });
      const token = issued.config.authorizationHeader.replace(/^Bearer\s+/, "");

      timestamp += 101;
      yield* {
        "provider-session": registry.revokeProviderSession(issued.config.providerSessionId),
        thread: registry.revokeThread(threadId),
        all: registry.revokeAll,
      }[revocation];
      yield* registry.touch(threadId);
      expect(yield* registry.resolve(token)).toBeUndefined();
    }),
);
