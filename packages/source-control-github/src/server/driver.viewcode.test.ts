import { SourceControlProviderKind } from "@t3tools/contracts/sourceControl";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as FeatureFlags from "@t3tools/shared/FeatureFlags";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as SourceControlRateLimit from "@t3tools/source-control-core/server/SourceControlRateLimit";
import * as TestSourceControlHost from "@t3tools/source-control-testing/TestSourceControlHost";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import { driver } from "./driver.ts";

// ViewCode: the driver must hand out the account-routing providers, not upstream's bare ones, so
// a repository only the second gh login can see is read with that login, reached through an SSH
// alias, without `gh auth switch`.
it.effect("the GitHub driver routes a repository to the gh login that can see it", () => {
  const requests: Array<{ readonly path: string; readonly account: string }> = [];
  const commands: Array<ReadonlyArray<string>> = [];
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      const path = new URL(request.url).pathname;
      const account = request.headers.authorization?.replace("Bearer credential-", "") ?? "none";
      requests.push({ path, account });
      const status = path.startsWith("/repos/work/") && account !== "work" ? 404 : 200;
      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(
            JSON.stringify({
              full_name: "work/private",
              html_url: "https://github.com/work/private",
              ssh_url: "git@github.com:work/private.git",
              default_branch: "main",
            }),
            { status, headers: { "content-type": "application/json" } },
          ),
        ),
      );
    }),
  );
  const host = TestSourceControlHost.layer({
    process: {
      run: (input) =>
        Effect.sync(() => {
          commands.push(input.args);
          if (input.command === "ssh")
            return TestSourceControlHost.processOutput("hostname github.com\n");
          if (input.command !== "gh" || input.args[0] === "config")
            return TestSourceControlHost.processOutput("");
          if (input.args[1] === "status")
            return TestSourceControlHost.processOutput(
              JSON.stringify({
                hosts: {
                  "github.com": ["personal", "work"].map((login) => ({
                    login,
                    host: "github.com",
                    state: "success",
                    active: login === "personal",
                  })),
                },
              }),
            );
          const account = input.args.includes("--user")
            ? input.args[input.args.indexOf("--user") + 1]
            : "personal";
          return TestSourceControlHost.processOutput(`credential-${account}`);
        }),
    },
  });
  return Effect.gen(function* () {
    const instance = yield* driver.make;
    const branch = yield* instance.sourceControl.getDefaultBranch({
      cwd: "/repo",
      context: {
        provider: {
          kind: SourceControlProviderKind.make("github"),
          name: "github.com-work",
          baseUrl: "https://github.com-work",
        },
        remoteName: "origin",
        remoteUrl: "git@github.com-work:work/private.git",
      },
    });
    assert.strictEqual(branch, "main");
    assert.deepStrictEqual(requests.at(-1), { path: "/repos/work/private", account: "work" });
    assert.isFalse(commands.some((args) => args.includes("switch")));
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Layer.mergeAll(
        host,
        http,
        NodeServices.layer,
        NodeCrypto.layer,
        SourceControlRateLimit.layer,
        FeatureFlags.layerTest(),
      ),
    ),
    Effect.provideService(HostProcess.Environment, {}),
  );
});
