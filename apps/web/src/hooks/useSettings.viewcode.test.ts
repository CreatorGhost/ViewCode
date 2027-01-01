import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { expect, it } from "vite-plus/test";

import { resolveThreadDetailsVisibility } from "../components/chat/threadDetailsItems";
import { getClientSettings, INITIAL_CLIENT_SETTINGS } from "./useSettings";

const shown = (settings: typeof DEFAULT_CLIENT_SETTINGS) => {
  const { usage, context, machineLoad } = resolveThreadDetailsVisibility(settings);
  return { usage, context, machineLoad };
};

it("turns usage, context and machine load on for a new install only", () => {
  // Nothing saved yet: the client runs on what it started with.
  expect(getClientSettings()).toBe(INITIAL_CLIENT_SETTINGS);
  expect(shown(INITIAL_CLIENT_SETTINGS)).toEqual({ usage: true, context: true, machineLoad: true });
  // Loading spreads saved settings over the contract defaults, never over the new-install
  // choices, so an install that saved nothing for an item it left off keeps it off.
  const savedBefore = {
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  };
  expect(shown({ ...DEFAULT_CLIENT_SETTINGS, ...savedBefore })).toEqual({
    usage: false,
    context: false,
    machineLoad: false,
  });
});
