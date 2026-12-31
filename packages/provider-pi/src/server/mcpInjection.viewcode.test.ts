import { assert, describe, it } from "@effect/vitest";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import { buildPiRpcLaunch } from "./mcpInjection.ts";

const mcpSession = {
  environmentId: EnvironmentId.make("environment-pi-t3-mcp"),
  threadId: ThreadId.make("thread-pi-t3-mcp"),
  providerSessionId: "mcp-session-pi",
  providerInstanceId: ProviderInstanceId.make("pi"),
  endpoint: "http://127.0.0.1:43123/mcp",
  authorizationHeader: "Bearer secret-pi-token",
  browserToolsAvailable: true,
};

// ViewCode: Pi agents reach `viewcode-review` (and the device and browser CLIs) through the
// launch environment, which upstream's Pi launch does not build.
describe("pi ViewCode CLI environment", () => {
  it("adds the current review CLI credential and preserves the provider PATH", () => {
    const launch = buildPiRpcLaunch({
      launchArgs: [],
      environment: { PATH: "/provider/bin" },
      mcpSession: {
        ...mcpSession,
        reviewEndpoint: "http://localhost/reviews",
        reviewCliShimDir: "/review-shim",
      },
      extensionPath: undefined,
    });
    assert.equal(launch.env.VIEWCODE_REVIEW_AUTH, "secret-pi-token");
    assert.equal(launch.env.VIEWCODE_REVIEW_ENDPOINT, "http://localhost/reviews");
    assert.equal(launch.env.PATH, "/review-shim:/provider/bin");
  });
});
