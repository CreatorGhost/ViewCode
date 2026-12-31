import { describe, expect, it } from "vite-plus/test";

import { effectiveContextWindow } from "./compaction.logic";

describe("effectiveContextWindow", () => {
  it("shows the compaction window when it is below the model's", () => {
    expect(effectiveContextWindow(1_000_000, 367_000)).toBe(400_000);
  });

  it("never exceeds the model's window", () => {
    expect(effectiveContextWindow(200_000, 180_000)).toBe(200_000);
    expect(effectiveContextWindow(1_000_000, null)).toBe(1_000_000);
    expect(effectiveContextWindow(null, 367_000)).toBeNull();
  });
});
