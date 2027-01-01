import { describe, expect, it } from "vite-plus/test";

import { createImageFlight, flightKeyframe } from "./imageFlight";

describe("flightKeyframe", () => {
  it("puts the image's centre over a square thumbnail and crops the sides", () => {
    expect(
      flightKeyframe(
        { x: 100, y: 100, width: 800, height: 400 },
        { x: 0, y: 500, width: 40, height: 40 },
        8,
      ),
    ).toEqual({
      transform: "translate(-480px, 220px) scale(0.1)",
      clipPath: "inset(0px 200px 0px 200px round 80px)",
    });
  });

  it("keeps the top of the image when the thumbnail shows the top", () => {
    expect(
      flightKeyframe(
        { x: 0, y: 0, width: 400, height: 800 },
        { x: 0, y: 0, width: 40, height: 40 },
        8,
        { x: 0.5, y: 0 },
      ),
    ).toEqual({
      transform: "translate(-180px, -360px) scale(0.1)",
      clipPath: "inset(0px 0px 400px 0px round 80px)",
    });
  });
});

describe("createImageFlight", () => {
  it("closes at once when the preview has no thumbnail to return to", () => {
    const flight = createImageFlight(null, 0, 3);
    let closed = 0;
    flight.leave(() => {
      closed += 1;
    });
    expect(flight.fromThumbnail).toBe(false);
    expect(closed).toBe(1);
    expect(flight.isLeaving()).toBe(false);
  });
});
