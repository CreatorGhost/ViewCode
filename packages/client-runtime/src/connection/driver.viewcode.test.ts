import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  ExecutionEnvironmentDescriptor,
  type ExecutionEnvironmentDescriptor as Descriptor,
} from "@t3tools/contracts/environment";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import { BearerConnectionProfile, type ConnectionCatalogEntry } from "./catalog.ts";
import * as Connectivity from "./connectivity.ts";
import * as ConnectionWakeups from "./wakeups.ts";
import * as ConnectionDriver from "./driver.ts";
import {
  BearerConnectionTarget,
  ConnectionBlockedError,
  RelayConnectionTarget,
  type ConnectionTarget,
} from "./model.ts";
import * as ConnectionResolver from "./resolver.ts";
import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";
import * as RpcSession from "../rpc/session.ts";

// ViewCode guard (a8703a320): a saved LAN address that another environment answers
// (the same IP on a different network) is never tried, so its token is never sent there.

const ENVIRONMENT_ID = EnvironmentId.make("environment-desk");
const LAN_TARGET = new BearerConnectionTarget({
  environmentId: ENVIRONMENT_ID,
  label: "Desk",
  connectionId: "bearer:lan",
});
const RELAY_TARGET = new RelayConnectionTarget({ environmentId: ENVIRONMENT_ID, label: "Desk" });
const LAN_THEN_RELAY: ConnectionCatalogEntry = {
  target: LAN_TARGET,
  profile: Option.some(
    new BearerConnectionProfile({
      connectionId: LAN_TARGET.connectionId,
      environmentId: ENVIRONMENT_ID,
      label: "Desk",
      httpBaseUrl: "http://192.168.1.10:3773/",
      wsBaseUrl: "ws://192.168.1.10:3773/",
    }),
  ),
  alternateRoutes: [{ target: RELAY_TARGET, profile: Option.none() }],
  enabled: true,
};

const encodeDescriptor = Schema.encodeSync(Schema.fromJsonString(ExecutionEnvironmentDescriptor));
const answeredBy = (environmentId: string) =>
  HttpClient.make((request) =>
    Effect.sync(() =>
      HttpClientResponse.fromWeb(
        request,
        new Response(
          encodeDescriptor({
            environmentId: EnvironmentId.make(environmentId),
            label: "Somebody else's machine",
            platform: { os: "linux", arch: "x64" },
            serverVersion: "0.1.0",
            capabilities: { repositoryIdentity: true },
          } satisfies Descriptor),
        ),
      ),
    ),
  );

const driverWith = (httpClient: HttpClient.HttpClient, prepared: Array<ConnectionTarget>) =>
  ConnectionDriver.make.pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(HttpClient.HttpClient, httpClient),
        Layer.succeed(ConnectionResolver.ConnectionResolver, {
          prepare: (entry) =>
            Effect.sync(() => prepared.push(entry.target)).pipe(
              Effect.andThen(
                Effect.fail(
                  new ConnectionBlockedError({ reason: "authentication", detail: "Sign in." }),
                ),
              ),
            ),
          prepareForUpdate: () => Effect.die(new Error("unused")),
        }),
        Layer.succeed(RpcSession.RpcSessionFactory, {
          connect: () => Effect.die(new Error("unused")),
        }),
        Layer.succeed(RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization, {
          rememberCheckedDescriptor: () => Effect.void,
        } as unknown as RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization["Service"]),
        Layer.succeed(Connectivity.Connectivity, {
          status: Effect.succeed("online" as const),
          changes: Stream.never,
        }),
        Layer.succeed(ConnectionWakeups.ConnectionWakeups, { changes: Stream.never }),
      ),
    ),
  );

describe("ConnectionDriver routes another environment answers", () => {
  it.effect("never prepares that route when checking for a better one", () =>
    Effect.gen(function* () {
      const prepared: Array<ConnectionTarget> = [];
      const driver = yield* driverWith(answeredBy("environment-other"), prepared);
      const lanRoute = { target: LAN_THEN_RELAY.target, profile: LAN_THEN_RELAY.profile };
      expect(yield* driver.preflight(LAN_THEN_RELAY, lanRoute)).toBe("silent");
      expect(prepared).toEqual([]);
    }),
  );

  it.effect("never prepares, and so never sends a credential to, that route", () =>
    Effect.gen(function* () {
      const prepared: Array<ConnectionTarget> = [];
      const driver = yield* driverWith(answeredBy("environment-other"), prepared);
      yield* driver.connect(LAN_THEN_RELAY, () => Effect.void).pipe(Effect.scoped, Effect.exit);
      expect(prepared.map((target) => target._tag)).toEqual(["RelayConnectionTarget"]);
    }),
  );
});

// ViewCode guard: away from home the saved LAN address never answers. Waiting out
// its whole check before trying the route that did answer added 2.5 seconds to
// every reconnect. Upstream now gives a silent nearby route a short grace once a
// farther one has answered, within its shared head start.
describe("ConnectionDriver routes that stay silent", () => {
  const connectWith = (lanCheck: Effect.Effect<ConnectionDriver.RouteCheck>) =>
    Effect.gen(function* () {
      const tried: Array<ConnectionTarget["_tag"]> = [];
      const fiber = yield* ConnectionDriver.connectOverRoutes(
        LAN_THEN_RELAY,
        (route) =>
          route.target._tag === "RelayConnectionTarget" ? Effect.succeed("answered") : lanCheck,
        (route) =>
          Effect.sync(() => {
            tried.push(route.target._tag);
            return { target: route.target } as never;
          }),
      ).pipe(Effect.scoped, Effect.forkChild);
      return { tried, fiber };
    });

  it.effect("stops waiting for a better route shortly after another route answers", () =>
    Effect.gen(function* () {
      const { tried, fiber } = yield* connectWith(
        Effect.sleep("2500 millis").pipe(Effect.as("silent" as const)),
      );
      yield* TestClock.adjust("99 millis");
      expect(tried).toEqual([]);
      yield* TestClock.adjust("1 millis");
      yield* Fiber.join(fiber);
      expect(tried).toEqual(["RelayConnectionTarget"]);
    }),
  );

  it.effect("still prefers a better route that answers within the head start", () =>
    Effect.gen(function* () {
      const { tried, fiber } = yield* connectWith(
        Effect.sleep("100 millis").pipe(Effect.as("answered" as const)),
      );
      yield* TestClock.adjust("100 millis");
      yield* Fiber.join(fiber);
      expect(tried).toEqual(["BearerConnectionTarget"]);
    }),
  );

  it.effect("waits out the whole check when no route has answered", () =>
    Effect.gen(function* () {
      const tried: Array<ConnectionTarget["_tag"]> = [];
      const fiber = yield* ConnectionDriver.connectOverRoutes(
        LAN_THEN_RELAY,
        () => Effect.sleep("2500 millis").pipe(Effect.as("silent" as const)),
        (route) =>
          Effect.sync(() => {
            tried.push(route.target._tag);
            return { target: route.target } as never;
          }),
      ).pipe(Effect.scoped, Effect.forkChild);
      yield* TestClock.adjust("2499 millis");
      expect(tried).toEqual([]);
      yield* TestClock.adjust("1 millis");
      yield* Fiber.join(fiber);
      expect(tried).toEqual(["BearerConnectionTarget"]);
    }),
  );
});
