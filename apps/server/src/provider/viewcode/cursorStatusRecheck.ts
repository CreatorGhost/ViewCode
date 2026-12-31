/**
 * Re-checks a Cursor provider whose status is not ready when the host wakes or
 * unlocks. A check that ran during or just after sleep (Keychain still locked,
 * Wi-Fi still joining) otherwise keeps its warning until the next health
 * refresh, which waits for client demand and pauses while the host is
 * constrained.
 *
 * Desktop power events already reach the server through `HostPowerMonitor`;
 * this only turns their wake edges into a refresh. Clients no longer report
 * their network state, and the background policy no longer publishes lease
 * changes, so focus and network return are left to the regular refresh.
 *
 * @module CursorStatusRecheck
 */
import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as HostPowerMonitor from "../../background/HostPowerMonitor.ts";
import * as ProviderRegistry from "../ProviderRegistry.ts";

export const hostWoke = (before: HostPowerSnapshot, after: HostPowerSnapshot) =>
  (before.suspended && !after.suspended) || (before.locked === "true" && after.locked === "false");

/** One element each time the host wakes or unlocks after the stream starts. */
export const hostWakes = (monitor: HostPowerMonitor.HostPowerMonitor["Service"]) =>
  Stream.unwrap(
    Effect.map(monitor.snapshot, (latest) =>
      monitor.streamChanges.pipe(
        Stream.mapAccum(
          () => latest,
          (previous, next) => [next, hostWoke(previous, next) ? [undefined] : []] as const,
        ),
      ),
    ),
  );

/** Signed out counts too: a login made in a terminal shows up after the next wake. */
const needsRecheck = (provider: ServerProvider) =>
  provider.driver === "cursor" &&
  provider.enabled &&
  provider.installed &&
  provider.status !== "ready";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const monitor = yield* HostPowerMonitor.HostPowerMonitor;
    const providers = yield* ProviderRegistry.ProviderRegistry;
    yield* hostWakes(monitor).pipe(
      Stream.runForEach(() =>
        Effect.gen(function* () {
          const stale = (yield* providers.getProviders).filter(needsRecheck);
          if (stale.length === 0) return;
          yield* Effect.logInfo("Re-checking Cursor status after wake", {
            instances: stale.length,
          });
          yield* Effect.forEach(
            stale,
            (provider) => providers.refreshInstance(provider.instanceId),
            { discard: true },
          );
        }),
      ),
      // Subscribed before the layer finishes building, so no wake right after startup is lost.
      Effect.forkScoped({ startImmediately: true }),
    );
  }),
);
