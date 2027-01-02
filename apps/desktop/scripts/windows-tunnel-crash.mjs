// A stand-in for the remote computer, and one Electron process per way it can refuse.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeHttps from "node:https";
import * as NodePath from "node:path";
import electron from "electron";
import { WebSocketServer } from "ws";

const here = import.meta.dirname;
const refuse = (headers, delay) => (socket, _request, _head) =>
  setTimeout(() => {
    const body = "Nothing listens there.";
    const lines = Object.entries({
      "content-type": "text/plain",
      "content-length": body.length,
      ...headers,
    });
    socket.write(
      `HTTP/1.1 404 Not Found\r\n${lines.map(([k, v]) => `${k}: ${v}\r\n`).join("")}\r\n${body}`,
    );
  }, delay);
const wss = new WebSocketServer({ noServer: true });
const accept = (then) => (socket, request, head) => wss.handleUpgrade(request, socket, head, then);
const proof = { "x-t3-tunnel-port-refused": "1" };
const cases = {
  "refused-with-proof": refuse(proof, 0),
  "refused-with-proof-slow": refuse(proof, 150),
  "refused-and-closed": refuse({ ...proof, connection: "close" }, 20),
  "refused-without-proof": refuse({}, 20),
  dropped: (socket) => setTimeout(() => socket.destroy(), 20),
  "accepted-then-1011": accept((ws) => ws.close(1011, "upstream failed")),
  "accepted-then-1011-slow": accept((ws) =>
    setTimeout(() => ws.close(1011, "upstream failed"), 120),
  ),
  "accepted-then-cut": accept((ws) => setTimeout(() => ws.terminate(), 50)),
};
const certDir = process.env.CERT_DIR;
const schemes = certDir ? ["ws", "wss"] : ["ws"];
const runs = [];
for (const scheme of schemes)
  for (const [name, handler] of Object.entries(cases)) {
    const server =
      scheme === "ws"
        ? NodeHttp.createServer()
        : NodeHttps.createServer({
            key: NodeFS.readFileSync(NodePath.join(certDir, "key.pem")),
            cert: NodeFS.readFileSync(NodePath.join(certDir, "cert.pem")),
          });
    server.on("upgrade", (request, socket, head) => {
      socket.on("error", () => {});
      handler(socket, request, head);
    });
    await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
    runs.push(
      () =>
        new Promise((done) => {
          const child = NodeChildProcess.spawn(
            electron,
            [
              NodePath.join(here, "bundle.cjs"),
              `--user-data-dir=${NodePath.join(process.env.RUNNER_TEMP ?? "/tmp", `tunnel-${scheme}-${name}`)}`,
            ],
            {
              env: {
                ...process.env,
                TUNNEL_URL: `${scheme}://127.0.0.1:${server.address().port}/api/preview/tunnel`,
                NODE_TLS_REJECT_UNAUTHORIZED: "0",
                ELECTRON_ENABLE_LOGGING: "1",
              },
            },
          );
          let out = "";
          child.stdout.on("data", (d) => (out += d));
          child.stderr.on("data", (d) => (out += d));
          const timer = setTimeout(() => child.kill(), 90_000);
          child.on("exit", (code, signal) => {
            clearTimeout(timer);
            server.closeAllConnections();
            server.close();
            const survived = out.includes("SURVIVED");
            console.log(
              `${survived ? "ok     " : "CRASHED"} ${scheme} ${name} exit=${code === null ? signal : `0x${(code >>> 0).toString(16)}`} rounds=${(out.match(/^round /gm) ?? []).length} last=${out.match(/^round .*$/gm)?.at(-1)}`,
            );
            if (!survived || out.includes("UNCAUGHT")) console.log(out.slice(-2500));
            done(survived);
          });
        }),
    );
  }
const results = [];
while (runs.length) results.push(...(await Promise.all(runs.splice(0, 4).map((run) => run()))));
console.log(`${results.filter((ok) => !ok).length} of ${results.length} crashed`);
process.exit(results.every(Boolean) ? 0 : 1);
