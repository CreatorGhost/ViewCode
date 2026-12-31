import { cdp } from "vite-plus/test/browser";
import { expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { ComposerSurface } from "./ComposerSurface";

// The running light forces a new frame, and a recomposite of the composer's
// backdrop blur, on every update: it must stay stepped and stop when unseen.
it("steps the live ring and pauses it when it cannot be seen", async () => {
  await using screen = await render(
    <div style={{ height: 300, overflow: "auto" }}>
      <ComposerSurface.Main>
        <ComposerSurface.LiveRing />
        <div style={{ height: 96 }} />
      </ComposerSurface.Main>
      <div style={{ height: 2000 }} />
    </div>,
    { router: false /* no routes involved */ },
  );
  const scroller = screen.container.firstElementChild as HTMLElement;
  const sweep = screen.container.querySelector<HTMLElement>("[data-composer-live-ring] > span")!;
  const playState = () => getComputedStyle(sweep).animationPlayState;

  expect(getComputedStyle(sweep).animationTimingFunction).toBe("steps(96)");
  await expect.poll(playState).toBe("running");

  scroller.scrollTop = 1000;
  await expect.poll(playState).toBe("paused");
  scroller.scrollTop = 0;
  await expect.poll(playState).toBe("running");

  const visibility = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState")!;
  try {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(playState()).toBe("paused");
  } finally {
    Object.defineProperty(document, "visibilityState", visibility);
    document.dispatchEvent(new Event("visibilitychange"));
  }
  expect(playState()).toBe("running");

  const emulateReducedMotion = (value: string) =>
    cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value }],
    });
  try {
    await emulateReducedMotion("reduce");
    await expect.poll(playState).toBe("paused");
    expect(getComputedStyle(sweep).animationName).toBe("none");
  } finally {
    await emulateReducedMotion("");
  }
});
