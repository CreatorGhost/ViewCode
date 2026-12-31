import { expect, it } from "vite-plus/test";

import {
  isDefaultThreadDetailsVisibility,
  NEW_INSTALL_THREAD_DETAILS_ITEMS,
  RESET_THREAD_DETAILS_ITEMS,
  resolveThreadDetailsVisibility,
  setThreadDetailsItem,
  THREAD_DETAILS_ITEMS,
} from "./threadDetailsItems";

const shown = (threadDetailsItems: Record<string, boolean>) =>
  resolveThreadDetailsVisibility({ threadDetailsItems, threadDetailsUsageEnabled: false });

it("starts a new install with usage, context and machine load on, which is also what Reset gives", () => {
  const visibility = shown(NEW_INSTALL_THREAD_DETAILS_ITEMS);
  expect(visibility).toMatchObject({ usage: true, context: true, machineLoad: true });
  expect(isDefaultThreadDetailsVisibility(visibility)).toBe(true);
  expect(RESET_THREAD_DETAILS_ITEMS.threadDetailsItems).toBe(NEW_INSTALL_THREAD_DETAILS_ITEMS);
});

it("keeps an item off that an earlier install left off or turned off", () => {
  // Off was the default then, so leaving it off saved nothing.
  expect(shown({})).toMatchObject({ usage: false, context: false, machineLoad: false });
  expect(shown({ usage: false, context: true })).toMatchObject({ usage: false, context: true });
  expect(isDefaultThreadDetailsVisibility(shown({}))).toBe(false);
});

it("keeps machine load off once a new install turns it off", () => {
  const settings = {
    threadDetailsItems: NEW_INSTALL_THREAD_DETAILS_ITEMS,
    threadDetailsUsageEnabled: false,
  };
  const machineLoad = THREAD_DETAILS_ITEMS.find((item) => item.id === "machineLoad")!;
  const saved = setThreadDetailsItem(settings, machineLoad, false);
  expect(shown(saved)).toMatchObject({ usage: true, context: true, machineLoad: false });
});
