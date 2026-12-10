import { describe, expect, it } from "vite-plus/test";

import { isImportedNativeSession } from "./ProviderTurnStartService.ts";

describe("isImportedNativeSession", () => {
  const threadId = "import:claudeagent:d8e10054-947a-4711-b6bb-dc750ab7eeb3";

  it("resumes the native session the thread was imported from", () => {
    expect(
      isImportedNativeSession(threadId, {
        providerSessionId: null,
        nativeThreadRef: { nativeId: "d8e10054-947a-4711-b6bb-dc750ab7eeb3" },
      }),
    ).toBe(true);
  });

  it("does not resume a new session started after switching accounts", () => {
    expect(
      isImportedNativeSession(threadId, {
        providerSessionId: "5b3b3795-5db1-4fd6-b04a-3954308f748e",
        nativeThreadRef: { nativeId: "5b3b3795-5db1-4fd6-b04a-3954308f748e" },
      }),
    ).toBe(false);
  });

  it("ignores threads that were not imported", () => {
    expect(
      isImportedNativeSession("thread-1", { providerSessionId: "thread-1", nativeThreadRef: null }),
    ).toBe(false);
  });
});
