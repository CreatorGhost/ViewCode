import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const branding = vi.hoisted(() => ({ APP_VERSION: "0.0.34" }));
vi.mock("./branding", () => branding);
import { manualServerUpdateCommand, resolveVersionMismatch } from "./versionSkew";

const MISMATCH_HINT =
  "Version mismatch. Try syncing the client and server to the same ViewCode version.";

describe("versionSkew", () => {
  it("updates only the proven install and safely quotes its paths", () => {
    expect(manualServerUpdateCommand("0.0.45", { kind: "npm-global", prefix: "/opt/node" })).toBe(
      "npm install --global --prefix '/opt/node' t3@0.0.45",
    );
    expect(
      manualServerUpdateCommand("0.0.45", { kind: "npm-global", prefix: "/opt/maria's node" }),
    ).toBe("npm install --global --prefix '/opt/maria'\\''s node' t3@0.0.45");
    expect(
      manualServerUpdateCommand("0.0.45", {
        kind: "t3-launcher",
        launcher: "t3",
        baseDir: "/home/u/.t3",
      }),
    ).toBe("'t3' update --base-dir '/home/u/.t3' 0.0.45");
    expect(
      manualServerUpdateCommand("0.0.45", {
        kind: "t3-launcher",
        launcher: "/opt/maria's bin/t3",
        baseDir: "/data/t3 home",
      }),
    ).toBe("'/opt/maria'\\''s bin/t3' update --base-dir '/data/t3 home' 0.0.45");
  });

  it("keeps runner and unknown commands as relaunches", () => {
    expect(manualServerUpdateCommand("0.0.45")).toBe("npx viewcode-app@0.0.45");
    expect(manualServerUpdateCommand("0.0.45", { kind: "npx" })).toBe("npx t3@0.0.45");
    expect(manualServerUpdateCommand("0.0.45", { kind: "pnpm-dlx" })).toBe("pnpm dlx t3@0.0.45");
    expect(manualServerUpdateCommand("0.0.45", { kind: "bunx" })).toBe("bunx t3@0.0.45");
  });
  beforeEach(() => {
    branding.APP_VERSION = "0.0.34";
  });

  it("returns a mismatch when the server is behind the client", () => {
    expect(resolveVersionMismatch("0.0.33")).toEqual({
      clientVersion: "0.0.34",
      serverVersion: "0.0.33",
      hint: MISMATCH_HINT,
    });
  });

  it("does not warn when the server is ahead of the client", () => {
    expect(resolveVersionMismatch("0.0.35")).toBeNull();
    expect(resolveVersionMismatch("9.9.9")).toBeNull();
  });

  it.each(["0.0.34-nightly.20260823.1124"])(
    "warns when nightly server %s is behind a nightly client on the same release",
    (serverVersion) => {
      branding.APP_VERSION = "0.0.34-nightly.20260824.1125";

      expect(resolveVersionMismatch(serverVersion)).toEqual({
        clientVersion: "0.0.34-nightly.20260824.1125",
        serverVersion,
        hint: MISMATCH_HINT,
      });
    },
  );
});

it("keeps ViewCode update commands on the ViewCode package while preserving legacy descriptors", () => {
  expect(
    manualServerUpdateCommand("0.1.0", {
      kind: "npm-global",
      prefix: "/opt/viewcode",
      packageName: "viewcode-app",
    }),
  ).toBe("npm install --global --prefix '/opt/viewcode' viewcode-app@0.1.0");
  expect(manualServerUpdateCommand("0.1.0", { kind: "npx", packageName: "viewcode-app" })).toBe(
    "npx viewcode-app@0.1.0",
  );
  expect(
    manualServerUpdateCommand("0.1.0", { kind: "pnpm-dlx", packageName: "viewcode-app" }),
  ).toBe("pnpm dlx viewcode-app@0.1.0");
  expect(manualServerUpdateCommand("0.1.0", { kind: "bunx", packageName: "viewcode-app" })).toBe(
    "bunx viewcode-app@0.1.0",
  );
  expect(manualServerUpdateCommand("0.1.0")).toBe("npx viewcode-app@0.1.0");
  expect(manualServerUpdateCommand("0.1.0", { kind: "npx" })).toBe("npx t3@0.1.0");
});
