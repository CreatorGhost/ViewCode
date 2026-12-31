import type { RemoteOpenTarget } from "@t3tools/contracts/editor";
import { isLocalLoopbackHost, isTailnetHost } from "@t3tools/shared/hostClassification";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as ProcessRunner from "../processRunner.ts";
import { makeStaleWhileRevalidate } from "./staleWhileRevalidate.ts";
import * as TailscaleAccess from "./TailscaleAccess.ts";
import * as Ref from "effect/Ref";

const SSH_PORT = 22;
// Host addresses carry no zone, so dialing one leaves through an arbitrary interface.
const IPV6_LINK_LOCAL = /^fe[89ab][0-9a-f]:/i;
const TARGETS_CACHE_TTL = "60 seconds";
// sshd's default MaxStartups 10:30:100 drops connections past 10 unauthenticated
// ones; Docker hosts list a gateway address per running bridge network.
const SSH_PROBE_BATCH = 4;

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
  const processRunner = yield* ProcessRunner.ProcessRunner;

  // macOS publishes its Bonjour name (System Settings → Local Hostname), which can
  // differ from the Unix hostname; elsewhere mDNS uses the hostname's first label.
  // ViewCode: connect-time lookups spawn nothing, so they reuse the name a fresh one read.
  const lastLocalHostName = yield* Ref.make("");
  const readMdnsHostLabel = Effect.fnUntraced(function* (spawn: boolean) {
    if (spawn && (yield* HostProcess.Platform) === "darwin") {
      const localHostName = yield* processRunner
        .run({
          command: "scutil",
          args: ["--get", "LocalHostName"],
          timeout: "5 seconds",
          timeoutBehavior: "timedOutResult",
        })
        .pipe(
          Effect.map((result) => (result.code === 0 ? result.stdout.trim() : "")),
          Effect.orElseSucceed(() => ""),
        );
      yield* Ref.set(lastLocalHostName, localHostName);
    }
    const localHostName = yield* Ref.get(lastLocalHostName);
    if (localHostName.length > 0) return localHostName;
    const hostname = yield* HostProcess.Hostname;
    return hostname.split(".")[0]?.trim() ?? "";
  });

  const sshdListensOnAny = (addresses: Iterable<string>) =>
    Effect.findFirst(Arr.chunksOf(Arr.fromIterable(addresses), SSH_PROBE_BATCH), (batch) =>
      Effect.forEach(batch, (address) => net.hasListenerOnHost(SSH_PORT, address), {
        concurrency: "unbounded",
      }).pipe(Effect.map((listening) => listening.includes(true))),
    ).pipe(Effect.map(Option.isSome));

  const discoverTargets = Effect.fnUntraced(
    function* (runTailscale: boolean) {
      const username = yield* HostProcess.Username;

      const tailscaleStatus = runTailscale
        ? yield* tailscale.status.pipe(Effect.orElseSucceed(() => null))
        : Option.getOrNull(yield* tailscale.cachedStatus);
      const magicDnsName =
        tailscaleStatus?.running === false ? null : (tailscaleStatus?.magicDnsName ?? null);
      const hostAddresses = [...(yield* yield* HostProcess.Addresses)];
      // Status lists only IPv4; take the tailnet IPv6 address from the interfaces.
      const tailnetAddresses = new Set([
        ...(tailscaleStatus?.tailnetIpv4Addresses ?? []),
        ...hostAddresses.filter(isTailnetHost),
      ]);

      const targets: Array<RemoteOpenTarget> = [];

      // Probe the addresses each peer dials: sshd may be bound (ListenAddress) to
      // loopback, the LAN or the tailnet alone, and Tailscale SSH needs no sshd.
      if (magicDnsName !== null) {
        const sshRoute =
          (yield* sshdListensOnAny(tailnetAddresses)) ||
          (runTailscale && (yield* tailscale.sshEnabled.pipe(Effect.orElseSucceed(() => false))));
        if (sshRoute) {
          targets.push({
            kind: "tailscale",
            host: magicDnsName,
            ...(username === null ? {} : { username }),
          });
        }
      }

      // Dialing a VPN tunnel address can loop inside the VPN client (Zscaler on macOS).
      const tunnelAddresses = yield* yield* HostProcess.TunnelAddresses;
      const lanAddresses = hostAddresses.filter(
        (address) =>
          !isLocalLoopbackHost(address) &&
          !IPV6_LINK_LOCAL.test(address) &&
          !tailnetAddresses.has(address) &&
          !tunnelAddresses.has(address),
      );
      if (!(yield* sshdListensOnAny(lanAddresses))) return targets;

      const mdnsHostLabel = yield* readMdnsHostLabel(runTailscale);
      if (mdnsHostLabel.length > 0) {
        targets.push({
          kind: "mdns",
          host: `${mdnsHostLabel}.local`,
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
