// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { assert, describe, it } from "@effect/vitest";
import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import * as HostPowerMonitor from "../../background/HostPowerMonitor.ts";
import * as ProviderRegistry from "../ProviderRegistry.ts";
import * as CursorStatusRecheck from "./cursorStatusRecheck.ts";

const NOW = DateTime.makeUnsafe("2026-10-22T09:00:00.000Z");

const awake: HostPowerSnapshot = {
  source: "electron-main",
  idle: "false",
  idleSeconds: 0,
  locked: "false",
  suspended: false,
  onBattery: "false",
  lowPowerMode: "false",
  thermalState: "nominal",
  stale: false,
  updatedAt: NOW,
};

describe("hostWoke", () => {
  it("fires on wake and unlock", () => {
    const { hostWoke } = CursorStatusRecheck;
    assert.isTrue(hostWoke({ ...awake, suspended: true }, awake));
    assert.isTrue(hostWoke({ ...awake, locked: "true" }, awake));
  });

  it("stays quiet for the periodic reports in between and on sleep", () => {
    const { hostWoke } = CursorStatusRecheck;
    assert.isFalse(hostWoke(awake, awake));
    assert.isFalse(hostWoke(awake, { ...awake, suspended: true }));
    assert.isFalse(hostWoke(awake, { ...awake, locked: "true" }));
  });
});

const provider = (
  driver: string,
  instanceId: string,
  status: ServerProvider["status"],
): ServerProvider => ({
  driver: ProviderDriverKind.make(driver),
  instanceId: ProviderInstanceId.make(instanceId),
  enabled: true,
  installed: true,
  version: "2026.10.01",
  status,
  checkedAt: "2026-10-22T08:00:00.000Z",
  auth: { status: "authenticated" },
  models: [],
  skills: [],
  slashCommands: [],
});

// The stale Cursor instance is last, so one refreshed by mistake shows up before it.
const PROVIDERS = [
  provider("cursor", "cursor_ok", "ready"),
  provider("codex", "codex_stale", "warning"),
  provider("cursor", "cursor_stale", "warning"),
];

describe("CursorStatusRecheck.layer", () => {
  it.effect("re-checks a Cursor status that is not ready when the host wakes", () =>
    Effect.gen(function* () {
      const refreshed = yield* Queue.unbounded<ProviderInstanceId>();
      const powerChanges = yield* PubSub.sliding<HostPowerSnapshot>(1);
      let power = awake;
      const layerPower = Layer.succeed(
        HostPowerMonitor.HostPowerMonitor,
        HostPowerMonitor.HostPowerMonitor.of({
          snapshot: Effect.sync(() => power),
          report: (next) =>
            Effect.sync(() => {
              power = next;
            }).pipe(Effect.andThen(PubSub.publish(powerChanges, next)), Effect.asVoid),
          streamChanges: Stream.fromPubSub(powerChanges),
        }),
      );
      const layerRegistry = Layer.mock(ProviderRegistry.ProviderRegistry)({
        getProviders: Effect.succeed(PROVIDERS),
        refreshInstance: (instanceId) =>
          Queue.offer(refreshed, instanceId).pipe(Effect.as(PROVIDERS)),
      });

      yield* Effect.gen(function* () {
        const hostPower = yield* HostPowerMonitor.HostPowerMonitor;
        // Lid closed, then opened.
        yield* hostPower.report({ ...awake, suspended: true });
        yield* hostPower.report({ ...awake, suspended: false });
        assert.equal(yield* Queue.take(refreshed), "cursor_stale");
        // Screen locked, then unlocked.
        yield* hostPower.report({ ...awake, locked: "true" });
        yield* hostPower.report({ ...awake, locked: "false" });
        assert.equal(yield* Queue.take(refreshed), "cursor_stale");
        assert.equal(yield* Queue.size(refreshed), 0);
      }).pipe(
        Effect.provide(
          CursorStatusRecheck.layer.pipe(
            Layer.provideMerge(Layer.merge(layerPower, layerRegistry)),
          ),
        ),
      );
    }),
  );

  it("is part of the server's runtime layers", () => {
    const server = NodeFS.readFileSync(
      NodePath.join(import.meta.dirname, "..", "..", "server.ts"),
      "utf8",
    );
    assert.include(server, "CursorStatusRecheck.layer.pipe(Layer.provide(layerHostPowerMonitor)),");
  });
});
