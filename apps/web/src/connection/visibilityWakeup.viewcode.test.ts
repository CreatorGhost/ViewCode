import { describe, expect, it } from "vite-plus/test";

import { browserDeviceType } from "./clientMetadata";
import { makeVisibilityWakeups, visibleWakeup } from "./visibilityWakeup";

// ViewCode guard: iOS has no native app, so people open ViewCode by URL in the
// browser. Returning to the tab used to wait up to 15 seconds on a socket iOS
// had already killed before reconnecting.

const IPHONE_SAFARI = {
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  platform: "iPhone",
  maxTouchPoints: 5,
};
const IPAD_SAFARI = {
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  platform: "MacIntel",
  maxTouchPoints: 5,
};
const MAC_SAFARI = { ...IPAD_SAFARI, maxTouchPoints: 0 };

describe("visibleWakeup", () => {
  it("gives a phone browser the short probe, and the replacing one after a long absence", () => {
    const deviceType = browserDeviceType(IPHONE_SAFARI);
    expect(visibleWakeup({ deviceType, hiddenForMs: 2_000 })).toBe("application-active-probe");
    expect(visibleWakeup({ deviceType, hiddenForMs: null })).toBe("application-active-probe");
    expect(visibleWakeup({ deviceType, hiddenForMs: 10_000 })).toBe("application-active-reconnect");
  });

  it("treats an iPad that reports a Mac user agent as a phone browser", () => {
    expect(visibleWakeup({ deviceType: browserDeviceType(IPAD_SAFARI), hiddenForMs: 60_000 })).toBe(
      "application-active-reconnect",
    );
  });

  it("leaves a desktop browser on the ordinary probe however long it was hidden", () => {
    expect(
      visibleWakeup({ deviceType: browserDeviceType(MAC_SAFARI), hiddenForMs: 3_600_000 }),
    ).toBe("application-active");
  });
});

describe("makeVisibilityWakeups", () => {
  it("measures the absence from when the page was first hidden", () => {
    let nowMs = 0;
    const wakeupFor = makeVisibilityWakeups("mobile", () => nowMs);
    const at = (ms: number, visibility: DocumentVisibilityState) => {
      nowMs = ms;
      return wakeupFor(visibility);
    };
    expect(at(0, "visible")).toBe("application-active-probe");
    expect(at(1_000, "hidden")).toBeNull();
    expect(at(9_000, "hidden")).toBeNull();
    expect(at(11_000, "visible")).toBe("application-active-reconnect");
    expect(at(12_000, "hidden")).toBeNull();
    expect(at(13_000, "visible")).toBe("application-active-probe");
  });
});
