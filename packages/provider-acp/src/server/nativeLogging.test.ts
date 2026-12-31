import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Layer from "effect/Layer";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { assert, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as AcpErrors from "effect-acp/errors";

import type * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import { makeAcpNativeLoggerFactory } from "./nativeLogging.ts";

const nodeServicesIt = it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer));
const encodeUnknownJson = Schema.encodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

nodeServicesIt("ACP native logging", (it) => {
  it.effect("records MCP attachment on every setup method without claiming tools were loaded", () =>
    Effect.gen(function* () {
      const records: Array<unknown> = [];
      const makeLogger = yield* makeAcpNativeLoggerFactory();
      const logger = makeLogger({
        nativeEventLogger: {
          filePath: "/tmp/provider-native.ndjson",
          write: (event) => Effect.sync(() => void records.push(event)),
          close: () => Effect.void,
        },
        provider: ProviderDriverKind.make("cursor"),
        threadId: ThreadId.make("thread-mcp"),
      });
      const secret = "private-MCP-value";
      for (const method of ["session/new", "session/load", "session/resume"]) {
        yield* logger.requestLogger!({
          method,
          status: "started",
          payload: {
            cwd: secret,
            sessionId: secret,
            mcpServers: [
              {
                type: "http",
                name: secret,
                url: secret,
                headers: [{ name: "Authorization", value: secret }],
              },
            ],
          },
        });
      }
      const serialized = encodeUnknownJson(records);
      assert.notInclude(serialized, secret);
      assert.equal(serialized.match(/"mcpServerCount":1/g)?.length, 3);
      assert.equal(serialized.match(/"mcpTransports":\["http"\]/g)?.length, 3);
      assert.equal(serialized.match(/"toolsAvailability":"unverified"/g)?.length, 3);
      assert.include(serialized, '"threadId":"thread-mcp"');
    }),
  );

  it.effect("records bounded request diagnostics without raw payloads", () =>
    Effect.gen(function* () {
      const records: Array<unknown> = [];
      const nativeEventLogger: ProviderEventLoggers.EventNdjsonLogger = {
        filePath: "/tmp/provider-native.ndjson",
        write: (event) => Effect.sync(() => void records.push(event)),
        close: () => Effect.void,
      };
      const makeLogger = yield* makeAcpNativeLoggerFactory();
      const logger = makeLogger({
        nativeEventLogger,
        provider: ProviderDriverKind.make("cursor"),
        threadId: ThreadId.make("thread-1"),
      });
      const secret = "secret-token-value";
      const requestLogger = logger.requestLogger;
      assert.exists(requestLogger);
      if (!requestLogger) return;

      yield* requestLogger({
        method: "session/prompt",
        payload: { prompt: secret, sessionId: secret },
        status: "failed",
        cause: Cause.fail(AcpErrors.AcpRequestError.internalError(secret, { token: secret })),
      });
      const serialized = encodeUnknownJson(records);
      assert.notInclude(serialized, secret);
      assert.include(serialized, '"method":"session/prompt"');
      assert.include(serialized, '"errorTag":"AcpRequestError"');
      assert.include(serialized, '"reasonCount":1');
    }),
  );

  it.effect("summarizes MCP transports without exposing native server configuration", () =>
    Effect.gen(function* () {
      const records: Array<unknown> = [];
      const makeLogger = yield* makeAcpNativeLoggerFactory();
      const logger = makeLogger({
        nativeEventLogger: {
          filePath: "/tmp/provider-native.ndjson",
          write: (event) => Effect.sync(() => void records.push(event)),
          close: () => Effect.void,
        },
        provider: ProviderDriverKind.make("grok"),
        threadId: ThreadId.make("thread-mcp"),
      });
      const secret = "private-native-server-configuration";
      yield* logger.requestLogger!({
        method: "session/new",
        status: "succeeded",
        payload: {
          mcpServers: [
            {
              name: secret,
              command: secret,
              args: [secret],
              env: [{ name: secret, value: secret }],
            },
            { type: "stdio", name: secret, command: secret },
            { type: "http", name: secret, url: secret, headers: [{ name: secret, value: secret }] },
            { type: "sse", name: secret, url: secret },
            { type: "acp", serverId: secret },
            { type: secret, name: secret },
            null,
          ],
        },
        result: { tools: [{ name: secret }] },
      });
      const serialized = encodeUnknownJson(records);
      assert.notInclude(serialized, secret);
      assert.include(serialized, '"mcpServerCount":7');
      assert.include(serialized, '"mcpTransports":["stdio","http","sse","acp","unknown"]');
      assert.include(serialized, '"toolsAvailability":"unverified"');
    }),
  );

  it.effect("distinguishes empty attachments from missing or unrelated payloads", () =>
    Effect.gen(function* () {
      const records: Array<unknown> = [];
      const makeLogger = yield* makeAcpNativeLoggerFactory();
      const logger = makeLogger({
        nativeEventLogger: {
          filePath: "/tmp/provider-native.ndjson",
          write: (event) => Effect.sync(() => void records.push(event)),
          close: () => Effect.void,
        },
        provider: ProviderDriverKind.make("cursor"),
        threadId: ThreadId.make("thread-mcp"),
      });
      for (const { method, payload } of [
        { method: "session/new", payload: { mcpServers: [] } },
        { method: "session/resume", payload: {} },
        { method: "session/load", payload: { mcpServers: "private-malformed-value" } },
        { method: "session/prompt", payload: { mcpServers: [{ type: "http" }] } },
      ]) {
        yield* logger.requestLogger!({ method, payload, status: "started" });
      }
      const serialized = encodeUnknownJson(records);
      assert.notInclude(serialized, "private-malformed-value");
      assert.equal(serialized.match(/"mcpServerCount":0/g)?.length, 1);
      assert.equal(serialized.match(/"mcpServerCount"/g)?.length, 1);
      assert.include(serialized, '"mcpTransports":[]');
      assert.equal(serialized.match(/"toolsAvailability":"unverified"/g)?.length, 1);
    }),
  );
});
