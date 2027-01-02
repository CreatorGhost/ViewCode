// Runs the desktop app's own LoopbackTunnel inside Electron, once per process.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NetService from "@t3tools/shared/Net";
import * as Electron from "electron";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ElectronWindow from "./electron/ElectronWindow.ts";
import * as LoopbackTunnel from "./preview/LoopbackTunnel.ts";

const url = process.env.TUNNEL_URL!;
const rounds = Number(process.env.ROUNDS ?? "15");
const log = (line: string) => process.stdout.write(`${line}\n`);
process.on("uncaughtException", (error) => log(`UNCAUGHT ${error.stack}`));

const program = Effect.gen(function* () {
  const runFork = Effect.runForkWith(yield* Effect.context<never>());
  let tunnel: LoopbackTunnel.LoopbackTunnel["Service"];
  const window = {
    isDestroyed: () => false,
    webContents: {
      send: (_channel: string, request: { readonly requestId: string }) =>
        setImmediate(() => runFork(tunnel.resolveAccess({ requestId: request.requestId, url }))),
    },
  };
  const services = yield* Layer.build(
    LoopbackTunnel.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(ElectronWindow.ElectronWindow, {
            currentMainOrFirst: Effect.succeedSome(window as never),
          } as never),
          NodeCrypto.layerSecureRandom,
          NetService.layer,
        ),
      ),
      Layer.provide(NodeServices.layer),
    ),
  );
  tunnel = Context.get(services, LoopbackTunnel.LoopbackTunnel);
  for (let round = 1; round <= rounds; round++) {
    const result = yield* tunnel.sharesLoopback("remote" as never).pipe(Effect.result);
    log(`round ${round} ${result._tag === "Success" ? result.success : result.failure._tag}`);
    yield* Effect.sleep("150 millis");
  }
}).pipe(Effect.scoped);

void Electron.app.whenReady().then(async () => {
  const shown = new Electron.BrowserWindow({ show: false });
  await shown.loadURL("about:blank");
  await Effect.runPromise(program as Effect.Effect<void>);
  log("SURVIVED");
  Electron.app.exit(0);
});
