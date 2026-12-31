import type { ViewCodeRelayState, ViewCodeRelayStatus } from "@t3tools/contracts/remoteAccess";
import { describe, expect, it } from "vite-plus/test";
import * as NetAddress from "effect/net/NetAddress";

import {
  classifyDialError,
  describeErrorChain,
  initialRelayHealth,
  NETWORK_FAILURES_BEFORE_NOTE,
  reconnectDelayMs,
  reduceRelayHealth,
  RELAY_REASON,
  resolveLocalTarget,
  type RelayHealth,
  stampTryingSince,
} from "./viewCodeRelayHealth.ts";

describe("reconnectDelayMs", () => {
  it("doubles from 1s to a 30s ceiling and shaves at most half off", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map((attempt) => reconnectDelayMs(attempt, 0))).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ]);
    expect(reconnectDelayMs(0, 0.999)).toBe(500);
    expect(reconnectDelayMs(5, 0.5)).toBe(22_500);
  });
});

describe("stampTryingSince", () => {
  const origin = "https://relay.example.workers.dev";
  const at = (status: ViewCodeRelayStatus, tryingSince?: number): ViewCodeRelayState => ({
    status,
    configured: true,
    httpBaseUrl: origin,
    ...(tryingSince === undefined ? {} : { tryingSince }),
  });

  it("starts a run of attempts once and keeps it while they keep failing", () => {
    const first = stampTryingSince(at("off"), at("connecting"), 1_000);
    expect(first.tryingSince).toBe(1_000);
    const later = stampTryingSince(first, at("reconnecting"), 61_000);
    expect(later.tryingSince).toBe(1_000);
    expect(stampTryingSince(later, at("blocked"), 90_000).tryingSince).toBe(1_000);
  });

  it("ends the run when connected, off or refused; a drop starts a new one", () => {
    const trying = at("reconnecting", 1_000);
    expect(stampTryingSince(trying, at("connected"), 5_000).tryingSince).toBeUndefined();
    expect(stampTryingSince(trying, at("off"), 5_000).tryingSince).toBeUndefined();
    expect(stampTryingSince(trying, at("auth-failed"), 5_000).tryingSince).toBeUndefined();
    expect(stampTryingSince(at("connected"), at("reconnecting"), 9_000).tryingSince).toBe(9_000);
  });
});

describe("classifyDialError", () => {
  it("names an untrusted issuer from Node's codes and messages", () => {
    for (const text of [
      "SELF_SIGNED_CERT_IN_CHAIN",
      "TypeError fetch failed UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      "unable to get local issuer certificate",
      "self-signed certificate in certificate chain",
    ]) {
      expect(classifyDialError(text).kind).toBe("tls-untrusted");
    }
    expect(classifyDialError("ECONNREFUSED").kind).toBe("network");
    expect(classifyDialError("getaddrinfo ENOTFOUND relay.example.workers.dev").kind).toBe(
      "network",
    );
    // A TLS/connection reset is a network failure, never an untrusted issuer:
    // it is temporary while a firewall categorises a new hostname.
    for (const text of ["ECONNRESET", "read ECONNRESET", "socket hang up", "UND_ERR_SOCKET"]) {
      expect(classifyDialError(text).kind).toBe("network");
    }
  });

  it("reads codes through the cause chain", () => {
    const error = new TypeError("fetch failed", {
      cause: Object.assign(new Error("boom"), { code: "SELF_SIGNED_CERT_IN_CHAIN" }),
    });
    expect(classifyDialError(describeErrorChain(error)).kind).toBe("tls-untrusted");
  });
});

describe("reduceRelayHealth", () => {
  it("shows connecting on the first attempt and reconnecting afterwards", () => {
    const first = reduceRelayHealth(initialRelayHealth, { type: "attempt" });
    expect(first.status).toBe("connecting");
    const connected = reduceRelayHealth(first, { type: "connected" });
    const dropped = reduceRelayHealth(connected, { type: "dropped", reason: "gone" });
    expect(dropped).toMatchObject({ status: "reconnecting", reason: "gone" });
    expect(reduceRelayHealth(dropped, { type: "attempt" }).status).toBe("reconnecting");
  });

  it("keeps blocked and auth-failed through further attempts, and turns off cleanly", () => {
    let health = initialRelayHealth;
    for (let index = 0; index < 3; index += 1) {
      health = reduceRelayHealth(health, {
        type: "dial-failed",
        failure: { kind: "tls-untrusted", detail: "x" },
      });
    }
    expect(health.status).toBe("blocked");
    expect(reduceRelayHealth(health, { type: "attempt" }).status).toBe("blocked");
    expect(reduceRelayHealth(health, { type: "off" })).toEqual(initialRelayHealth);
    const refused = reduceRelayHealth(initialRelayHealth, {
      type: "dial-failed",
      failure: { kind: "auth" },
    });
    expect(reduceRelayHealth(refused, { type: "attempt" }).status).toBe("auth-failed");
  });

  it("never goes terminal on connection resets, and escalates the note over time", () => {
    const reset = {
      type: "dial-failed",
      failure: { kind: "network", detail: "ECONNRESET" },
    } as const;
    let health: RelayHealth = reduceRelayHealth(initialRelayHealth, { type: "attempt" });
    // Three resets in a row: still reconnecting, never blocked or auth-failed.
    for (let index = 0; index < 3; index += 1) {
      health = reduceRelayHealth(health, reset);
      expect(health.status).toBe("reconnecting");
      expect(health.reason).toBe(RELAY_REASON.network);
    }
    // Keep resetting: once past the threshold the wording escalates, but it is
    // still reconnecting and still retrying.
    while (health.networkFailures < NETWORK_FAILURES_BEFORE_NOTE) {
      health = reduceRelayHealth(health, reset);
    }
    expect(health.status).toBe("reconnecting");
    expect(health.reason).toBe(RELAY_REASON.stillConnecting);

    // A reset followed by a successful dial connects cleanly, note cleared.
    const connected = reduceRelayHealth(health, { type: "connected" });
    expect(connected).toMatchObject({ status: "connected", reason: undefined, networkFailures: 0 });
  });
});

describe("resolveLocalTarget", () => {
  it("uses loopback for a wildcard bind and the socket path in no-port mode", () => {
    expect(resolveLocalTarget(NetAddress.inetAddressFromStringUnsafe("0.0.0.0:3773"))).toEqual({
      kind: "tcp",
      host: "127.0.0.1",
      port: 3773,
    });
    expect(resolveLocalTarget(NetAddress.inetAddressFromStringUnsafe("192.168.1.5:3773"))).toEqual({
      kind: "tcp",
      host: "192.168.1.5",
      port: 3773,
    });
    expect(resolveLocalTarget(NetAddress.unixPathAddress("/tmp/vc.sock"))).toEqual({
      kind: "socket",
      path: "/tmp/vc.sock",
    });
  });
});
