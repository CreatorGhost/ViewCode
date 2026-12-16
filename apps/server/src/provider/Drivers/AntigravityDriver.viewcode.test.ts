import { assert, describe, it } from "@effect/vitest";

import { antigravityAgentEnvironment, googleSignInUrlInLine } from "./AntigravityDriver.ts";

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

// ViewCode guards for Antigravity on Windows, where sign-in showed no link and the agent lost tools.
describe("Antigravity on Windows", () => {
  it("keeps Windows' own Path spelling when adding ViewCode's tools", () => {
    const environment = antigravityAgentEnvironment({ Path: "C:\\Windows\\System32" }, undefined, {
      agentDeviceEnvironment: { PATH: "C:\\vc\\device", PATH_SEPARATOR: ";" },
    });
    assert.strictEqual(environment.Path, "C:\\vc\\device;C:\\Windows\\System32");
    assert.strictEqual(environment.PATH, undefined);
  });

  it("finds the Google sign-in link on stdout, after a prefix, or from the browser helper", () => {
    const link =
      "https://accounts.google.com/o/oauth2/auth?client_id=x&redirect_uri=https%3A%2F%2Fcodeassist.google.com&state=s";
    assert.strictEqual(googleSignInUrlInLine(link), link);
    assert.strictEqual(googleSignInUrlInLine(`Open this link to sign in: ${link}`), link);
    assert.strictEqual(googleSignInUrlInLine(`__T3_ANTIGRAVITY_AUTH_URL__"${link}"`), link);
    assert.strictEqual(googleSignInUrlInLine("Unpacking runtime…"), null);
  });
});
