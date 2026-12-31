import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import type { ConnectionCatalogEntry } from "./catalog.ts";
import * as Connectivity from "./connectivity.ts";
import * as ConnectionDriver from "./driver.ts";
import {
  ConnectionTransientError,
  PrimaryConnectionTarget,
  type PreparedConnection,
  type SupervisorConnectionState,
} from "./model.ts";
import type { WsRpcProtocolClient } from "../rpc/protocol.ts";
import type * as RpcSession from "../rpc/session.ts";
import * as EnvironmentSupervisor from "./supervisor.ts";
import * as ConnectionWakeups from "./wakeups.ts";

// ViewCode guard: returning to the phone after a long background probes the
// session and keeps it when it answers. Replacing it at once showed
// "Reconnecting…" on every return to the app.

const TARGET = new PrimaryConnectionTarget({
  environmentId: EnvironmentId.make("environment-desk"),
  label: "Desk",
  httpBaseUrl: "https://desk.example.test",
  wsBaseUrl: "wss://desk.example.test",
});
const ENTRY: ConnectionCatalogEntry = { target: TARGET, profile: Option.none(), enabled: true };
const PREPARED: PreparedConnection = {
  environmentId: TARGET.environmentId,
  label: TARGET.label,
  httpBaseUrl: TARGET.httpBaseUrl,
  socketUrl: "wss://desk.example.test/ws",
  httpAuthorization: null,
  target: TARGET,
};
const CLIENT = {} as WsRpcProtocolClient;

const makeSupervisor = Effect.fnUntraced(function* (probe: Effect.Effect<void>) {
  const sessions = yield* Ref.make(0);
  const probes = yield* Ref.make(0);
  const wakeups = yield* Queue.unbounded<ConnectionWakeups.ConnectionWakeup>();
  const supervisor = yield* EnvironmentSupervisor.make(ENTRY, { initiallyDesired: true }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(Connectivity.Connectivity, {
          status: Effect.succeed("online" as const),
          changes: Stream.never,
        }),
        Layer.succeed(ConnectionWakeups.ConnectionWakeups, {
          changes: Stream.fromQueue(wakeups),
        }),
        Layer.succeed(ConnectionDriver.ConnectionDriver, {
          connect: () =>
            Ref.update(sessions, (count) => count + 1).pipe(
              Effect.as({
                refusedRouteIds: [],
                prepared: PREPARED,
                session: {
                  client: CLIENT,
                  initialConfig: Effect.never,
                  subscribeServerConfig: () => Stream.never,
                  ready: Effect.void,
                  socketOpened: Effect.void,
                  probe: Ref.update(probes, (count) => count + 1).pipe(Effect.andThen(probe)),
                  inboundFrames: Effect.succeed(0),
                  awaitingReply: Effect.succeed(false),
                  closed: Effect.never,
                } satisfies RpcSession.RpcSession,
              }),
            ),
          preflight: () => Effect.succeed("unchecked" as const),
          checkHost: () => Effect.succeed("unchecked" as const),
        }),
      ),
    ),
  );
  const awaitState = (predicate: (state: SupervisorConnectionState) => boolean) =>
    SubscriptionRef.changes(supervisor.state).pipe(Stream.filter(predicate), Stream.runHead);
  const awaitProbe = Effect.gen(function* () {
    for (let turn = 0; turn < 100 && (yield* Ref.get(probes)) === 0; turn += 1) {
      yield* Effect.yieldNow;
    }
  });
  return { supervisor, sessions, probes, wakeups, awaitState, awaitProbe };
});

describe("EnvironmentSupervisor long mobile resume", () => {
  it.effect("keeps a session that answers the probe", () =>
    Effect.gen(function* () {
      const harness = yield* makeSupervisor(Effect.void);
      yield* harness.awaitState((state) => state.phase === "connected");

      yield* Queue.offer(harness.wakeups, "application-active-long");
      yield* harness.awaitProbe;
      yield* TestClock.adjust("10 seconds");

      expect(yield* Ref.get(harness.probes)).toBe(1);
      expect(yield* Ref.get(harness.sessions)).toBe(1);
      const state = yield* SubscriptionRef.get(harness.supervisor.state);
      expect(state.phase).toBe("connected");
      expect(state.generation).toBe(1);
    }),
  );

  it.effect("replaces a session that stays silent, without backoff or a reported failure", () =>
    Effect.gen(function* () {
      const harness = yield* makeSupervisor(Effect.never);
      yield* harness.awaitState((state) => state.phase === "connected");

      yield* Queue.offer(harness.wakeups, "application-active-long");
      yield* harness.awaitProbe;
      yield* TestClock.adjust("5 seconds");
      const replaced = yield* harness.awaitState(
        (state) => state.phase === "connected" && state.generation === 2,
      );
      expect(Option.getOrThrow(replaced).lastFailure).toBeNull();
      expect(yield* Ref.get(harness.sessions)).toBe(2);
    }),
  );
});

// ViewCode guard: phones cap the retry ladder (apps/mobile/src/connection/runtime.ts), so a Mac
// that slept for minutes is found soon after it wakes instead of up to five minutes later.
const attemptsWhileHostIsDown = Effect.fnUntraced(function* (retryMaxDelayMs?: number) {
  const attempts = yield* Ref.make(0);
  yield* EnvironmentSupervisor.make(ENTRY, {
    initiallyDesired: true,
    ...(retryMaxDelayMs === undefined ? {} : { retryMaxDelayMs }),
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(Connectivity.Connectivity, {
          status: Effect.succeed("online" as const),
          changes: Stream.never,
        }),
        Layer.succeed(ConnectionWakeups.ConnectionWakeups, { changes: Stream.never }),
        Layer.succeed(ConnectionDriver.ConnectionDriver, {
          connect: () =>
            Ref.update(attempts, (count) => count + 1).pipe(
              Effect.andThen(
                Effect.fail(
                  new ConnectionTransientError({ reason: "transport", detail: "Host is asleep." }),
                ),
              ),
            ),
          preflight: () => Effect.succeed("unchecked" as const),
          checkHost: () => Effect.succeed("unchecked" as const),
        }),
      ),
    ),
  );
  for (let second = 0; second < 600; second += 1) yield* TestClock.adjust("1 second");
  return yield* Ref.get(attempts);
});

describe("EnvironmentSupervisor retry ceiling", () => {
  it.effect("retries a long-down host at most every 20 seconds when capped", () =>
    Effect.gen(function* () {
      const capped = yield* attemptsWhileHostIsDown(20_000);
      const uncapped = yield* attemptsWhileHostIsDown();
      // Ten minutes at one attempt per 10-20 seconds, against a ladder that reaches 150-300 s.
      expect(capped).toBeGreaterThanOrEqual(30);
      expect(uncapped).toBeLessThan(15);
    }),
  );
});
