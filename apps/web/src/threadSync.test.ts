import { describe, expect, it } from "vite-plus/test";

import { resolveThreadSyncPhase } from "./threadSync";

describe("resolveThreadSyncPhase", () => {
  it("says a stalled first load is stalled instead of loading forever", () => {
    expect(
      resolveThreadSyncPhase({
        detailExists: false,
        shellExists: true,
        status: "synchronizing",
        hasError: false,
        stalled: true,
      }),
    ).toBe("stalled");
    // Data that arrives later wins over the stall.
    expect(
      resolveThreadSyncPhase({
        detailExists: true,
        shellExists: true,
        status: "synchronizing",
        hasError: false,
        stalled: true,
      }),
    ).toBe("syncing");
  });
});
