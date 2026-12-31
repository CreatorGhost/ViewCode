// @effect-diagnostics nodeBuiltinImport:off - reads ws.ts's own source for a wiring guard.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import { AdminPolicyRef } from "@t3tools/shared/viewcodeAdminPolicy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { describe, expect } from "vite-plus/test";

import * as ProcessRunner from "../processRunner.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as RemoteOpenTargets from "./RemoteOpenTargets.ts";
import * as TailscaleAccess from "./TailscaleAccess.ts";

// ViewCode guards (69a4b5d3a): loading the app runs no `tailscale`. Connect-time SSH route
// lookups read only the tailnet status a Tailscale feature already read, and fresh lookups go
// through the Tailscale switch, so a user who turned Tailscale off never has it run. Any spawn
// here is a defect.

const layer = (input: { readonly tailscaleEnabled: boolean }) =>
  RemoteOpenTargets.layer.pipe(
    Layer.provideMerge(TailscaleAccess.layer),
    Layer.provideMerge(
      Layer.mergeAll(
        ProcessRunner.layer.pipe(
          Layer.provideMerge(
            Layer.succeed(
              ChildProcessSpawner.ChildProcessSpawner,
              ChildProcessSpawner.make(() => Effect.die(new Error("tailscale ran"))),
            ),
          ),
        ),
        Layer.succeed(NetService.NetService, {
          canListenOnHost: () => Effect.succeed(true),
          probeListenOnHost: () => Effect.succeed(true),
          isPortAvailableOnLoopback: () => Effect.succeed(true),
          hasListenerOnHost: () => Effect.succeed(true),
          reserveLoopbackPort: () => Effect.succeed(40_000),
          findAvailablePort: (preferred) => Effect.succeed(preferred),
        }),
        ServerSettings.ServerSettingsService.layerTest({
          tailscaleEnabled: input.tailscaleEnabled,
        }),
        Layer.succeed(HostProcess.Environment, {}),
        Layer.succeed(HostProcess.Username, null),
        Layer.succeed(AdminPolicyRef, {
          blockedDrivers: [],
          tailscaleBlocked: false,
          problem: null,
        }),
      ),
    ),
  );

describe("RemoteOpenTargets without running tailscale (ViewCode)", () => {
  it.effect("serves the config's cached routes without probing", () =>
    Effect.gen(function* () {
      const service = yield* RemoteOpenTargets.RemoteOpenTargets;
      expect(yield* service.cachedTargets).toEqual(Option.none());
    }).pipe(Effect.provide(layer({ tailscaleEnabled: true }))),
  );

  it.effect("looks up routes without tailscale when the Tailscale setting is off", () =>
    Effect.gen(function* () {
      const service = yield* RemoteOpenTargets.RemoteOpenTargets;
      expect(yield* service.resolveTargets()).toEqual([{ kind: "mdns", host: "bb-1.local" }]);
    }).pipe(
      Effect.provideService(HostProcess.Hostname, "bb-1"),
      Effect.provide(layer({ tailscaleEnabled: false })),
    ),
  );

  it.effect("looks up connect-time routes without running tailscale even when it is on", () =>
    Effect.gen(function* () {
      const service = yield* RemoteOpenTargets.RemoteOpenTargets;
      expect(yield* service.resolveTargets()).toEqual([{ kind: "mdns", host: "bb-1.local" }]);
      expect(yield* service.resolveSettledTargets()).toEqual([
        { kind: "mdns", host: "bb-1.local" },
      ]);
    }).pipe(
      Effect.provideService(HostProcess.Hostname, "bb-1"),
      Effect.provide(layer({ tailscaleEnabled: true })),
    ),
  );

  it("runs a fresh lookup only for the explicit open-in-editor request", () => {
    const ws = NodeFS.readFileSync(NodePath.join(import.meta.dirname, "..", "ws.ts"), "utf8");
    const fresh = ws.split("remoteOpenTargets.resolveFreshTargets(").length - 1;
    expect(fresh).toBe(1);
    const rpc = ws.indexOf("[WS_METHODS.serverResolveRemoteOpenTargets]");
    expect(rpc).toBeGreaterThan(-1);
    expect(ws.indexOf("remoteOpenTargets.resolveFreshTargets(", rpc)).toBeGreaterThan(rpc);
  });
});
