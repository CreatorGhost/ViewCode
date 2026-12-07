import { type RemoteOpenTarget } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import { makeStaleWhileRevalidate } from "./staleWhileRevalidate.ts";
import * as TailscaleAccess from "./TailscaleAccess.ts";

const SSH_PORT = 22;
const TARGETS_CACHE_TTL = "60 seconds";

export class RemoteOpenTargets extends Context.Service<
  RemoteOpenTargets,
  {
    /**
     * Looks for SSH routes: a local sshd, and Tailscale when it is allowed. Serves the last
     * result while a stale one refreshes. ViewCode: runs no `tailscale`, so a client connect
     * never does; the tailnet name comes from the last status a Tailscale feature read.
     */
    readonly resolveTargets: () => Effect.Effect<ReadonlyArray<RemoteOpenTarget>>;
    /** Waits for an expired value's refresh instead of answering stale. */
    readonly resolveSettledTargets: () => Effect.Effect<ReadonlyArray<RemoteOpenTarget>>;
    /**
     * ViewCode: looks for routes now, asking `tailscale` when it is allowed. Only "open in
     * editor" asks, through server.resolveRemoteOpenTargets.
     */
    readonly resolveFreshTargets: () => Effect.Effect<ReadonlyArray<RemoteOpenTarget>>;
    /**
     * ViewCode: the last resolved routes for the server config, or none yet. Never probes, so
     * loading the app runs no `tailscale`.
     */
    readonly cachedTargets: Effect.Effect<Option.Option<ReadonlyArray<RemoteOpenTarget>>>;
  }
>()("t3/environment/RemoteOpenTargets") {}

/** @public */
export const make = Effect.gen(function* () {
  const net = yield* NetService.NetService;
  // ViewCode: every `tailscale` spawn goes through TailscaleAccess, which honours the
  // Tailscale switch and IT policy and caches its answers.
  const tailscale = yield* TailscaleAccess.TailscaleAccess;
  const lastTargets = yield* Ref.make(Option.none<ReadonlyArray<RemoteOpenTarget>>());

  const discoverTargets = Effect.fnUntraced(
    function* (runTailscale: boolean) {
      // Check both loopback families: sshd can be bound IPv6-only.
      const sshdListening = yield* Effect.zipWith(
        net.hasListenerOnHost(SSH_PORT, "127.0.0.1"),
        net.hasListenerOnHost(SSH_PORT, "::1"),
        (ipv4, ipv6) => ipv4 || ipv6,
      );
      const username = yield* HostProcess.Username;

      const tailscaleStatus = runTailscale
        ? yield* tailscale.status.pipe(Effect.orElseSucceed(() => null))
        : Option.getOrNull(yield* tailscale.cachedStatus);
      const magicDnsName =
        tailscaleStatus?.running === false ? null : (tailscaleStatus?.magicDnsName ?? null);

      const targets: Array<RemoteOpenTarget> = [];

      if (!sshdListening) {
        // sshd may listen only on the tailnet address (ListenAddress), and Tailscale SSH
        // needs no local sshd; tailscaled alone does not prove an SSH route.
        if (magicDnsName === null) return targets;
        const tailnetSshdListening = yield* Effect.forEach(
          tailscaleStatus?.tailnetIpv4Addresses ?? [],
          (address) => net.hasListenerOnHost(SSH_PORT, address),
        ).pipe(Effect.map((listening) => listening.includes(true)));
        const sshRoute =
          tailnetSshdListening ||
          (runTailscale && (yield* tailscale.sshEnabled.pipe(Effect.orElseSucceed(() => false))));
        if (sshRoute) {
          targets.push({
            kind: "tailscale",
            host: magicDnsName,
            ...(username === null ? {} : { username }),
          });
        }
        return targets;
      }

      if (magicDnsName !== null) {
        targets.push({
          kind: "tailscale",
          host: magicDnsName,
          ...(username === null ? {} : { username }),
        });
      }

      // hostname() may be an FQDN; mDNS always uses <first-label>.local.
      const hostname = yield* HostProcess.Hostname;
      const shortHostname = hostname.split(".")[0]?.trim();
      if (shortHostname !== undefined && shortHostname.length > 0) {
        targets.push({
          kind: "mdns",
          host: `${shortHostname}.local`,
          ...(username === null ? {} : { username }),
        });
      }

      return targets;
    },
    Effect.tap((targets) => Ref.set(lastTargets, Option.some(targets))),
  );

  // Advertised on every client connect; probing sshd and tailscaled is slow
  // on a loaded host, so serve the last result while it refreshes.
  const swrTargets = yield* makeStaleWhileRevalidate(discoverTargets(false), TARGETS_CACHE_TTL);

  // A tailnet name found before Tailscale was turned off is no longer a route.
  const cachedTargets = Effect.gen(function* () {
    const last = yield* Ref.get(lastTargets);
    if (Option.isNone(last) || (yield* tailscale.blockReason) === null) return last;
    return Option.some(last.value.filter((target) => target.kind !== "tailscale"));
  });

  return RemoteOpenTargets.of({
    resolveTargets: Effect.fn("RemoteOpenTargets.resolveTargets")(function () {
      return swrTargets.read;
    }),
    resolveSettledTargets: Effect.fn("RemoteOpenTargets.resolveSettledTargets")(function () {
      return swrTargets.settled;
    }),
    resolveFreshTargets: Effect.fn("RemoteOpenTargets.resolveFreshTargets")(function () {
      return discoverTargets(true);
    }),
    cachedTargets,
  });
});

export const layer = Layer.effect(RemoteOpenTargets, make);
