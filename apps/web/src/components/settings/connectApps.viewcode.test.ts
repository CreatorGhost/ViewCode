import { draftOf, newVariableDraft } from "@t3tools/client-runtime/mcp-server-form";
import { expect, it } from "vite-plus/test";

import {
  connectAction,
  draftUsesMore,
  isPopularAppConnected,
  isProblemUnderMore,
  POPULAR_APPS,
} from "./connectApps";

// Guards ViewCode's "Connect an app": what a tile may offer, and what waits under More.
it("offers only hosted apps that need an address and a sign-in", () => {
  // Exact, so a merge or a typo cannot point a tile at another host.
  expect(POPULAR_APPS).toEqual([
    { id: "sentry", name: "Sentry", url: "https://mcp.sentry.dev/mcp" },
  ]);
  expect(new Set(POPULAR_APPS.map((app) => app.id)).size).toBe(POPULAR_APPS.length);
  for (const app of POPULAR_APPS) {
    expect(app.id).toMatch(/^[a-z][a-z0-9_-]*$/);
    const url = new URL(app.url);
    expect(url.protocol).toBe("https:");
    expect(url.username + url.password + url.search + url.hash).toBe("");
    expect(Object.keys(app).toSorted()).toEqual(["id", "name", "url"]);
  }
});

it("knows a popular app the environment already has by its address", () => {
  const [app] = POPULAR_APPS;
  const http = (url: string) => ({
    enabled: true,
    transport: { type: "http" as const, url, headers: [] },
  });
  expect(isPopularAppConnected(app, { mine: http(app.url) })).toBe(true);
  expect(isPopularAppConnected(app, { other: http("https://other.example/mcp") })).toBe(false);
});

it("keeps More closed for a plain server and opens it for one that uses it", () => {
  const plain = draftOf("docs", { type: "http", url: "https://docs.example/mcp", headers: [] });
  expect(draftUsesMore(plain)).toBe(false);
  expect(draftUsesMore({ ...plain, variables: [newVariableDraft()] })).toBe(true);
  expect(draftUsesMore({ ...plain, oauth: { ...plain.oauth, manual: true } })).toBe(true);
  expect(draftUsesMore({ ...draftOf("files"), eager: true })).toBe(true);
  expect(isProblemUnderMore(undefined)).toBe(false);
  expect(isProblemUnderMore({ field: "url", reason: "missing" })).toBe(false);
  expect(isProblemUnderMore({ field: "clientId", reason: "missing" })).toBe(true);
  expect(isProblemUnderMore({ field: "variable", id: 1, reason: "value" })).toBe(true);
});

it("says Sign in only for an address that sends no headers", () => {
  const url = draftOf("docs", { type: "http", url: "https://docs.example/mcp", headers: [] });
  expect(connectAction(url)).toBe("sign-in");
  expect(connectAction({ ...url, variables: [newVariableDraft()] })).toBe("connect");
  expect(connectAction(draftOf("files"))).toBe("connect");
});
