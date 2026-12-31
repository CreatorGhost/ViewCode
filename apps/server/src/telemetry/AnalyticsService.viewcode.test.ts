import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as AnalyticsService from "./AnalyticsService.ts";

// ViewCode guard (439a21dfa9): the fork ships no collector, so nothing is sent, whatever tier is
// saved or asked for, unless an operator names one with T3CODE_TELEMETRY_HOST.
it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("ViewCode analytics", (it) => {
  it.effect.each([
    { env: {}, tier: "minimal" },
    { env: {}, tier: "full" },
    { env: { T3CODE_TELEMETRY_ENABLED: "true" }, tier: "full" },
  ] as const)("sends nothing without a configured collector ($tier, $env)", ({ env, tier }) =>
    Effect.gen(function* () {
      const requests: Array<string> = [];
      const client = HttpClient.make((request) => {
        requests.push(request.url);
        return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null)));
      });
      yield* Effect.gen(function* () {
        const analytics = yield* AnalyticsService.AnalyticsService;
        assert.equal((yield* analytics.status).effectiveTier, "off");
        assert.isFalse(yield* analytics.record("feature.used", { feature: "terminal.open" }));
        yield* analytics.flush;
      }).pipe(
        Effect.provide(
          AnalyticsService.layer.pipe(
            Layer.provide(
              Layer.mergeAll(
                ServerConfig.ServerConfig.layerTest(process.cwd(), { prefix: "vc-telemetry-" }),
                ConfigProvider.layer(ConfigProvider.fromUnknown({})),
                Layer.succeed(HostProcess.Environment, env),
                Layer.succeed(HttpClient.HttpClient, client),
                ManagedPolicy.layerTest(),
                ServerSettings.layerTest({ telemetryTier: tier }),
              ),
            ),
          ),
        ),
      );
      assert.deepEqual(requests, []);
    }),
  );
});
