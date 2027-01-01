/* oxlint-disable effecttsgo/node-builtin-import -- The fake local server is plain node:http. */
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { FrameType, makeJsonFrame } from "@t3tools/shared/viewcodeRelayProtocol";
import { expect, it } from "vite-plus/test";

import { createRelayForwarder } from "./relayForwarder.ts";
import type { LocalTarget } from "./viewCodeRelayHealth.ts";

// ViewCode guard: a desktop client signs its WebSocket upgrade (DPoP) for the relay's public
// address. If the local server sees its own address instead, it refuses every laptop that
// connects through Quick connect, while phones, which do not sign, still work.
it.each(["tcp", "socket"] as const)(
  "presents the relay's public address on a WebSocket upgrade over %s (ViewCode)",
  async (mode) => {
    const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "vc-relay-"));
    const path = NodePath.join(directory, "local.sock");
    const upgrade = Promise.withResolvers<unknown>();
    const server = NodeHttp.createServer();
    server.on("upgrade", (request, socket) => {
      upgrade.resolve({
        host: request.headers.host,
        proto: request.headers["x-forwarded-proto"],
        path: request.url,
      });
      socket.destroy();
    });
    await new Promise<void>((resolve) => {
      if (mode === "socket") server.listen(path, resolve);
      else server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    const target: LocalTarget =
      typeof address === "object" && address !== null
        ? { kind: "tcp", host: "127.0.0.1", port: address.port }
        : { kind: "socket", path };
    const forwarder = createRelayForwarder({
      target,
      // An upgrade that never reaches the local server fails here instead of hanging.
      send: () => upgrade.resolve(undefined),
      onOversizedMessage: () => undefined,
    });
    try {
      forwarder.receive(
        makeJsonFrame(FrameType.WsOpen, 9, {
          path: "/ws?orchestrationProtocol=2",
          headers: [
            ["x-forwarded-host", "relay.example.workers.dev"],
            ["x-forwarded-proto", "https"],
          ],
          protocols: [],
        }),
      );
      expect(await upgrade.promise).toEqual({
        host: "relay.example.workers.dev",
        proto: "https",
        path: "/ws?orchestrationProtocol=2",
      });
    } finally {
      forwarder.closeAll();
      await new Promise((resolve) => server.close(resolve));
      NodeFS.rmSync(directory, { recursive: true, force: true });
    }
  },
);
