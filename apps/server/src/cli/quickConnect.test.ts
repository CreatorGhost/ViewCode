// oxlint-disable effecttsgo/node-builtin-import -- the command is run against a real local HTTP server.
import * as NodeHttp from "node:http";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import type { ViewCodeRelaySetupState } from "@t3tools/contracts/remoteAccess";
import * as NetService from "@t3tools/shared/Net";
import { RELAY_HOST_SECRET_NAME } from "@t3tools/shared/viewcodeRelayProtocol";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as TestConsole from "effect/testing/TestConsole";

import { runCliWith } from "../binCli.ts";
import {
  makePersistedServerRuntimeState,
  persistServerRuntimeState,
} from "../serverRuntimeState.ts";
import {
  followRelaySetup,
  patchRelaySettings,
  quickConnectPlan,
  settingsFileRelayAccess,
} from "./quickConnect.ts";

const WORKER_URL = "https://viewcode-relay.me.workers.dev";

const follow = (
  states: ReadonlyArray<ViewCodeRelaySetupState>,
  options: {
    readonly account?: string;
    /** What setup reports after an account is chosen. */
    readonly afterChoice?: ReadonlyArray<ViewCodeRelaySetupState>;
  } = {},
) => {
  const printed: Array<string> = [];
  const chosen: Array<string> = [];
  return followRelaySetup({
    setup: {
      changes: Stream.fromIterable(states).pipe(
        Stream.concat(
          Stream.suspend(() =>
            Stream.fromIterable(chosen.length === 0 ? [] : (options.afterChoice ?? [])),
          ),
        ),
      ),
      chooseAccount: (accountId) =>
        Effect.sync(() => {
          chosen.push(accountId);
        }),
    },
    account: Option.fromNullishOr(options.account),
    print: (line) =>
      Effect.sync(() => {
        printed.push(line);
      }),
  }).pipe(
    Effect.map((outcome) => ({ outcome, printed, chosen })),
    Effect.mapError((error) => ({ message: error.message, printed, chosen })),
  );
};

describe("quickConnectPlan", () => {
  it("needs a new relay without an address or without this computer's secret", () => {
    assert.strictEqual(quickConnectPlan({ enabled: false, url: null, hasSecret: false }), "new");
    assert.strictEqual(
      quickConnectPlan({ enabled: true, url: WORKER_URL, hasSecret: false }),
      "new",
    );
  });

  it("turns a stored relay back on, and leaves a working one alone", () => {
    assert.strictEqual(
      quickConnectPlan({ enabled: false, url: WORKER_URL, hasSecret: true }),
      "reuse",
    );
    assert.strictEqual(
      quickConnectPlan({ enabled: true, url: WORKER_URL, hasSecret: true }),
      "ready",
    );
  });
});

describe("patchRelaySettings", () => {
  it("keeps every other setting and the address when only the switch changes", () => {
    const settings = { theme: "dark", viewcodeRelay: { enabled: true, url: WORKER_URL } };
    assert.deepStrictEqual(patchRelaySettings(settings, { enabled: false }), {
      theme: "dark",
      viewcodeRelay: { enabled: false, url: WORKER_URL },
    });
  });

  it("removes the address when it is cleared", () => {
    assert.deepStrictEqual(
      patchRelaySettings(
        { viewcodeRelay: { enabled: true, url: WORKER_URL } },
        { enabled: false, url: null },
      ),
      { viewcodeRelay: { enabled: false } },
    );
  });
});

describe("settingsFileRelayAccess", () => {
  const withSettingsFile = <A, E>(
    contents: string | null,
    use: (settingsPath: string) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
  ) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "viewcode-quick-connect-" });
      const settingsPath = path.join(directory, "settings.json");
      if (contents !== null) yield* fs.writeFileString(settingsPath, contents);
      return yield* use(settingsPath);
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)));

  it.effect("writes the relay into a home that has no settings file yet", () =>
    withSettingsFile(null, (settingsPath) =>
      Effect.gen(function* () {
        const access = yield* settingsFileRelayAccess(settingsPath);
        assert.strictEqual(yield* access.readRelayUrl, null);
        yield* access.saveRelaySettings({ enabled: true, url: WORKER_URL });
        assert.deepStrictEqual(yield* access.current, { enabled: true, url: WORKER_URL });
      }),
    ),
  );

  it.effect("keeps the person's other settings, even in a file with comments", () =>
    withSettingsFile('{\n  // mine\n  "theme": "dark",\n}\n', (settingsPath) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const access = yield* settingsFileRelayAccess(settingsPath);
        yield* access.saveRelaySettings({ enabled: true, url: WORKER_URL });
        assert.deepStrictEqual(JSON.parse(yield* fs.readFileString(settingsPath)), {
          theme: "dark",
          viewcodeRelay: { enabled: true, url: WORKER_URL },
        });
      }),
    ),
  );

  it.effect("never replaces a settings file it cannot read", () =>
    withSettingsFile("not json at all", (settingsPath) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const access = yield* settingsFileRelayAccess(settingsPath);
        const saved = yield* Effect.exit(
          access.saveRelaySettings({ enabled: true, url: WORKER_URL }),
        );
        assert.strictEqual(saved._tag, "Failure");
        assert.strictEqual(yield* fs.readFileString(settingsPath), "not json at all");
      }),
    ),
  );
});

describe("followRelaySetup", () => {
  it.effect("shows the sign-in page and code once, then reports the relay ready", () =>
    Effect.gen(function* () {
      const signingIn: ViewCodeRelaySetupState = {
        status: "running",
        step: "signing-in",
        signIn: {
          url: "https://dash.cloudflare.com/oauth2/device",
          code: "WDJB-MJHT",
          openUrl: "https://dash.cloudflare.com/oauth2/device?user_code=WDJB-MJHT",
          lines: [],
        },
      };
      const result = yield* follow([
        { status: "running", step: "checking-tools", message: "Getting ready…" },
        signingIn,
        signingIn,
        { status: "running", step: "deploying", message: "Setting up your relay…" },
        { status: "succeeded", message: "Quick connect is set up." },
      ]);
      assert.strictEqual(result.outcome, "ready");
      assert.deepStrictEqual(result.printed, [
        "Getting ready…",
        "Sign in to Cloudflare: open https://dash.cloudflare.com/oauth2/device?user_code=WDJB-MJHT on any device.",
        "Check that the page shows this code: WDJB-MJHT",
        "Setting up your relay…",
      ]);
    }),
  );

  it.effect("falls back to wrangler's own lines when the sign-in page was not recognised", () =>
    Effect.gen(function* () {
      const result = yield* follow([
        {
          status: "running",
          step: "signing-in",
          signIn: { lines: ["Visit the page wrangler names", "and enter ABCD"] },
        },
        { status: "succeeded" },
      ]);
      assert.deepStrictEqual(result.printed, ["Visit the page wrangler names", "and enter ABCD"]);
    }),
  );

  const severalAccounts: ViewCodeRelaySetupState = {
    status: "needs-account",
    accounts: [
      { id: "aaa111", name: "Personal" },
      { id: "bbb222", name: "Work" },
    ],
  };

  it.effect("lists the accounts and how to choose one when the sign-in reaches several", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(follow([severalAccounts]));
      assert.include(failure.message, "--account <id>");
      assert.include(failure.message, "aaa111  Personal");
      assert.include(failure.message, "bbb222  Work");
      assert.deepStrictEqual(failure.chosen, []);
    }),
  );

  it.effect("continues on the account given with --account", () =>
    Effect.gen(function* () {
      const result = yield* follow([severalAccounts], {
        account: "bbb222",
        afterChoice: [{ status: "succeeded" }],
      });
      assert.strictEqual(result.outcome, "ready");
      assert.deepStrictEqual(result.chosen, ["bbb222"]);
    }),
  );

  it.effect("still offers a code when the saved relay is not answering yet", () =>
    Effect.gen(function* () {
      const result = yield* follow([
        {
          status: "unreachable",
          problem: "network-refused",
          message: "Your relay is set up, but this network still blocks its new address.",
        },
      ]);
      assert.strictEqual(result.outcome, "waiting");
      assert.deepStrictEqual(result.printed, [
        "Your relay is set up, but this network still blocks its new address.",
      ]);
    }),
  );

  it.effect("stops when the relay refuses this computer's secret", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        follow([
          {
            status: "unreachable",
            problem: "credential-rejected",
            message: "The relay does not accept this computer's secret.",
          },
        ]),
      );
      assert.include(failure.message, "does not accept this computer's secret");
    }),
  );

  it.effect("reports a failure with what Cloudflare's tool said", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        follow([
          {
            status: "failed",
            message: "Cloudflare did not accept the relay. Try again.",
            details: "✘ [ERROR] quota exceeded",
          },
        ]),
      );
      assert.include(failure.message, "Cloudflare did not accept the relay.");
      assert.include(failure.message, "quota exceeded");
    }),
  );

  it.effect("asks for a workers.dev address and a second run when the account has none", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        follow([
          {
            status: "needs-subdomain",
            message: "Your Cloudflare account needs a free workers.dev address first.",
          },
        ]),
      );
      assert.include(failure.message, "Then run this command again.");
    }),
  );
});

describe("viewcode quick-connect", () => {
  const runQuickConnect = (baseDir: string) =>
    Effect.gen(function* () {
      yield* runCliWith(["quick-connect", "--base-dir", baseDir], { version: "0.0.0" });
      return (yield* TestConsole.logLines)
        .filter((line): line is string => typeof line === "string")
        .join("\n");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.merge(NodeServices.layer, NodeCrypto.layer),
          NetService.layer,
          TestConsole.layer,
          FetchHttpClient.layer,
        ),
      ),
    );

  /** A running server as the command finds one: its state file and the descriptor it answers with. */
  const withRunningServer = <A, E, R>(
    use: (stateDir: string, baseDir: string) => Effect.Effect<A, E, R>,
  ) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const server = yield* Effect.acquireRelease(
        Effect.callback<NodeHttp.Server>((resume) => {
          const created = NodeHttp.createServer((request, response) => {
            if (request.url !== "/.well-known/t3/environment") {
              response.writeHead(404);
              response.end();
              return;
            }
            response.writeHead(200, { "content-type": "application/json" });
            response.end(
              JSON.stringify({
                environmentId: "quick-connect-test-environment",
                label: "my-vps",
                platform: { os: "linux", arch: "x64" },
                serverVersion: "0.0.1",
                capabilities: { repositoryIdentity: true },
              }),
            );
          });
          created.listen(0, "127.0.0.1", () => resume(Effect.succeed(created)));
        }),
        (created) => Effect.sync(() => created.close()),
      );
      const address = server.address();
      if (address === null || typeof address === "string") {
        return yield* Effect.die("Expected a TCP address");
      }
      const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "viewcode-quick-connect-cli-" });
      const stateDir = path.join(baseDir, "userdata");
      yield* persistServerRuntimeState({
        path: path.join(stateDir, "server-runtime.json"),
        state: yield* makePersistedServerRuntimeState({
          config: { host: "127.0.0.1", devUrl: undefined },
          port: address.port,
        }),
      });
      return yield* use(stateDir, baseDir);
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)));

  it.effect("prints a pairing code through the relay when Quick connect is already set up", () =>
    withRunningServer((stateDir, baseDir) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* fs.writeFileString(
          path.join(stateDir, "settings.json"),
          JSON.stringify({ viewcodeRelay: { enabled: true, url: WORKER_URL } }),
        );
        yield* fs.makeDirectory(path.join(stateDir, "secrets"), { recursive: true });
        yield* fs.writeFileString(
          path.join(stateDir, "secrets", `${RELAY_HOST_SECRET_NAME}.bin`),
          "host-secret",
        );

        const output = yield* runQuickConnect(baseDir);

        assert.include(output, "Pairing with my-vps");
        assert.include(output, `Pairing URL: ${WORKER_URL}/pair#token=`);
        assert.notInclude(output, "Setting up Quick connect");
      }),
    ),
  );

  it.effect("deploys nothing and says to start ViewCode when no server is running", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "viewcode-quick-connect-none-" });
      const failure = yield* Effect.flip(runQuickConnect(baseDir));
      assert.include(String(failure), "No running ViewCode server found.");
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer))),
  );
});
