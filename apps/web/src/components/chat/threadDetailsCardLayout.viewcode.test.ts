import { expect, it } from "vite-plus/test";

import { seedDockedThreadDetails } from "./threadDetailsItems";
import { DOCKED_MIN_CHAT_WIDTH, resolveThreadDetailsCardLayout } from "./threadDetailsCardLayout";

const lane = { padding: 48, minChatWidth: 640 };
const place = (width: number, options: { narrowestWidth?: number; topInset?: number } = {}) =>
  resolveThreadDetailsCardLayout({
    container: { width, height: 800 },
    width: 280,
    lane,
    frame: null,
    ...options,
  });

// The canvas is what is left beside the sidebar and any open right panel, so one rule covers both.
it("docks the card flush at the edge, full height, while the chat keeps its docked minimum", () => {
  const narrowest = 280 + 32 + 48 + DOCKED_MIN_CHAT_WIDTH;
  expect(narrowest).toBe(840);
  expect(place(1184)).toEqual({ x: 904, right: 0, width: 280, y: 0, height: 800 });
  expect(place(narrowest)).not.toBeNull();
  expect(place(narrowest - 1)).toBeNull();
  // 1440 wide with the sidebar and a right panel open leaves the canvas too narrow.
  expect(place(620)).toBeNull();
  // A right panel sliding in: the card gives way as soon as the narrow end would not fit.
  expect(place(1184, { narrowestWidth: 700 })).toBeNull();
});

it("starts the docked card below the find bar", () => {
  expect(place(1184, { topInset: 44 })).toMatchObject({ y: 56, height: 744 });
});

it("turns context, usage limits and machine load on the first time the card docks, once", () => {
  const untouched = { threadDetailsItems: { gitActions: true }, threadDetailsUsageEnabled: false };
  expect(seedDockedThreadDetails(untouched)).toEqual({
    threadDetailsDockSeeded: true,
    threadDetailsItems: { gitActions: true, usage: true, context: true, machineLoad: true },
  });
  // Someone who already chose one of them keeps exactly that choice.
  expect(seedDockedThreadDetails({ ...untouched, threadDetailsItems: { context: true } })).toEqual({
    threadDetailsDockSeeded: true,
  });
  // Turned off again after the first docking, they stay off.
  expect(seedDockedThreadDetails({ ...untouched, threadDetailsDockSeeded: true })).toBeNull();
});
