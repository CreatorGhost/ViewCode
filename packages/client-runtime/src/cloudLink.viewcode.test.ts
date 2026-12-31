import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { RelayWebClientId } from "@t3tools/contracts/relay";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { mSource } from "gt-i18n";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as HttpClient from "effect/http/HttpClient";
import { afterEach, vi } from "vite-plus/test";
import {
  AVAILABLE_CONNECTION_STATE,
  type PreparedConnection,
  PrimaryConnectionTarget,
  EnvironmentSupervisor,
} from "./connection/index.ts";
import { type RpcSession } from "./rpc/index.ts";
import { EnvironmentRegistry } from "./connection/index.ts";
import { ManagedRelay } from "./relay/index.ts";
import { layerRemoteHttpClient } from "./rpc/index.ts";

import { linkEnvironmentToCloud } from "./cloudLink.ts";

const TARGET = {
  environmentId: "environment-1",
  label: "Desktop",
  httpBaseUrl: "http://127.0.0.1:3000",
  wsBaseUrl: "ws://127.0.0.1:3000",
};

const HOST = {
  relayUrl: "https://relay.example.test",
  m: mSource,
  prepareTunnel: () => Effect.void,
};

const createProof = vi.fn(() => Effect.succeed("dpop-proof"));
const layerDpopSigner = Layer.succeed(
  ManagedRelay.ManagedRelayDpopSigner,
  ManagedRelay.ManagedRelayDpopSigner.of({
    thumbprint: Effect.succeed("thumbprint"),
    createProof,
  }),
);

function layerRelay() {
  const layerHttp = layerRemoteHttpClient(globalThis.fetch);
  return Layer.mergeAll(
    layerHttp,
    ManagedRelay.layer({
      relayUrl: "https://relay.example.test",
      clientId: RelayWebClientId,
    }).pipe(Layer.provideMerge(layerDpopSigner), Layer.provide(layerHttp)),
  );
}

function layerRegistry() {
  return Layer.effect(
    EnvironmentRegistry.EnvironmentRegistry,
    Effect.gen(function* () {
      const client = {} as unknown as RpcSession["client"];
      const session: RpcSession = {
        client,
        initialConfig: Effect.never,
        subscribeServerConfig: (input = {}) => client.subscribeServerConfig(input),
        ready: Effect.void,
        probe: Effect.void,
        socketOpened: Effect.void,
        inboundFrames: Effect.succeed(0),
        awaitingReply: Effect.succeed(false),
        closed: Effect.never,
      };
      const makeSupervisor = Effect.fn(function* (prepared: Option.Option<PreparedConnection>) {
        return EnvironmentSupervisor.EnvironmentSupervisor.of({
          target: new PrimaryConnectionTarget({
            environmentId: EnvironmentId.make(TARGET.environmentId),
            label: TARGET.label,
            httpBaseUrl: TARGET.httpBaseUrl,
            wsBaseUrl: TARGET.wsBaseUrl,
          }),
          state: yield* SubscriptionRef.make(AVAILABLE_CONNECTION_STATE),
          session: yield* SubscriptionRef.make(Option.some(session)),
          prepared: yield* SubscriptionRef.make(prepared),
          connect: Effect.void,
          disconnect: Effect.void,
          retryNow: Effect.void,
        } satisfies EnvironmentSupervisor.EnvironmentSupervisor["Service"]);
      });
      const supervisors = new Map([
        [
          TARGET.environmentId,
          yield* makeSupervisor(
            Option.some({
              environmentId: EnvironmentId.make(TARGET.environmentId),
              label: TARGET.label,
              httpBaseUrl: TARGET.httpBaseUrl,
              socketUrl: `${TARGET.wsBaseUrl}/ws`,
              httpAuthorization: { _tag: "Bearer", token: "desktop-bearer-token" },
              target: new PrimaryConnectionTarget({
                environmentId: EnvironmentId.make(TARGET.environmentId),
                label: TARGET.label,
                httpBaseUrl: TARGET.httpBaseUrl,
                wsBaseUrl: TARGET.wsBaseUrl,
              }),
            }),
          ),
        ],
      ]);
      const supervisorFor = (environmentId: EnvironmentId) => supervisors.get(environmentId)!;
      const registry = {
        run: <A, E, R>(environmentId: EnvironmentId, effect: Effect.Effect<A, E, R>) =>
          Effect.provideService(
            effect,
            EnvironmentSupervisor.EnvironmentSupervisor,
            supervisorFor(environmentId),
          ),
        runStream: <A, E, R>(environmentId: EnvironmentId, stream: Stream.Stream<A, E, R>) =>
          Stream.provideService(
            stream,
            EnvironmentSupervisor.EnvironmentSupervisor,
            supervisorFor(environmentId),
          ),
      } as unknown as EnvironmentRegistry.EnvironmentRegistry["Service"];
      return EnvironmentRegistry.EnvironmentRegistry.of(registry);
    }),
  );
}

function layerServices() {
  return Layer.mergeAll(layerRelay(), layerRegistry());
}

function withServices<A, E>(
  effect: Effect.Effect<
    A,
    E,
    | HttpClient.HttpClient
    | ManagedRelay.ManagedRelayClient
    | EnvironmentRegistry.EnvironmentRegistry
  >,
) {
  return effect.pipe(Effect.provide(layerServices()));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cloud link provisioning retry (ViewCode)", () => {
  const LINK_TARGET = { environmentId: EnvironmentId.make(TARGET.environmentId) };
  const requestJson = async (input: RequestInfo | URL, init?: RequestInit) =>
    JSON.parse(await new Request(input, init).text());

  it.effect("retries provisioning once with a fresh challenge and proof", () =>
    Effect.gen(function* () {
      let challenges = 0;
      let links = 0;
      const proofs: string[] = [];
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new Request(input, init).url;
        if (url.endsWith("/environment-link-challenges")) {
          challenges += 1;
          return Response.json({
            challenge: `challenge-${challenges}`,
            expiresAt: "2026-06-06T00:05:00.000Z",
          });
        }
        if (url.endsWith("/link-proof")) {
          const payload = await requestJson(input, init);
          return Response.json(`proof-for-${payload.challenge}`);
        }
        if (url.endsWith("/environment-links")) {
          links += 1;
          proofs.push((await requestJson(input, init)).proof);
          if (links === 1) {
            return Response.json(
              {
                _tag: "RelayEnvironmentLinkUnavailableError",
                code: "environment_link_unavailable",
                reason: "managed_endpoint_provisioning_failed",
                traceId: "first-attempt",
              },
              { status: 503 },
            );
          }
          return Response.json({
            ok: true,
            environmentId: TARGET.environmentId,
            cloudUserId: "user-1",
            endpoint: {
              httpBaseUrl: "https://desktop.example.test",
              wsBaseUrl: "wss://desktop.example.test",
              providerKind: "cloudflare_tunnel",
            },
            endpointRuntime: null,
            relayIssuer: "https://relay.example.test",
            environmentCredential: "credential",
            cloudMintPublicKey: "key",
          });
        }
        return Response.json({ ok: true, endpointRuntimeStatus: { status: "configured" } });
      });
      vi.stubGlobal("fetch", fetchMock);
      yield* withServices(
        linkEnvironmentToCloud(HOST, { target: LINK_TARGET, clerkToken: "clerk-token" }),
      );
      expect(proofs).toEqual(["proof-for-challenge-1", "proof-for-challenge-2"]);
      expect(fetchMock).toHaveBeenCalledTimes(7);
    }),
  );

  it.effect("stops after two provisioning attempts and preserves the final trace", () =>
    Effect.gen(function* () {
      let attempts = 0;
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new Request(input, init).url;
        if (url.endsWith("/environment-link-challenges")) {
          return Response.json({ challenge: "challenge", expiresAt: "2026-06-06T00:05:00.000Z" });
        }
        if (url.endsWith("/link-proof")) return Response.json("proof");
        attempts += 1;
        return Response.json(
          {
            _tag: "RelayEnvironmentLinkUnavailableError",
            code: "environment_link_unavailable",
            reason: "managed_endpoint_provisioning_failed",
            traceId: `attempt-${attempts}`,
          },
          { status: 503 },
        );
      });
      vi.stubGlobal("fetch", fetchMock);
      const error = yield* withServices(
        linkEnvironmentToCloud(HOST, { target: LINK_TARGET, clerkToken: "clerk-token" }),
      ).pipe(Effect.flip);
      expect(attempts).toBe(2);
      expect(error.traceId).toBe("attempt-2");
      expect(fetchMock).toHaveBeenCalledTimes(6);
    }),
  );
});
