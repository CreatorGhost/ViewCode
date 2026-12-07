import { assert, describe, it } from "@effect/vitest";

import { antigravityAgentEnvironment } from "./AntigravityDriver.ts";

describe("antigravityAgentEnvironment", () => {
  it("gives the agent the session's review, browser and device CLIs on its PATH", () => {
    const environment = antigravityAgentEnvironment(
      { PATH: "/usr/bin", HOME: "/home/user" },
      { THREAD_VAR: "1" },
      {
        agentDeviceEnvironment: { PATH: "/state/device/bin", AGENT_DEVICE_URL: "http://device" },
        reviewEndpoint: "http://server/api/review",
        reviewCliShimDir: "/state/review/bin",
        authorizationHeader: "Bearer secret",
        browserEndpoint: "http://server/api/browser",
        browserCliShimDir: "/state/browser/bin",
        browserToolsAvailable: true,
      },
    );
    assert.strictEqual(environment.HOME, "/home/user");
    assert.strictEqual(environment.THREAD_VAR, "1");
    assert.strictEqual(environment.AGENT_DEVICE_URL, "http://device");
    assert.strictEqual(environment.VIEWCODE_REVIEW_ENDPOINT, "http://server/api/review");
    assert.strictEqual(environment.VIEWCODE_REVIEW_AUTH, "secret");
    assert.strictEqual(environment.VIEWCODE_BROWSER_ENDPOINT, "http://server/api/browser");
    assert.strictEqual(
      environment.PATH,
      "/state/device/bin:/state/review/bin:/state/browser/bin:/usr/bin",
    );
  });

  it("leaves the environment alone without a session", () => {
    const base = { PATH: "/usr/bin" };
    assert.deepStrictEqual(antigravityAgentEnvironment(base, undefined, undefined), base);
  });
});
