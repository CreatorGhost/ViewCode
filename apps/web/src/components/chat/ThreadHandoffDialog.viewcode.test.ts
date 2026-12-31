import type { LinkableMachine } from "@t3tools/client-runtime/link-request";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { buildThreadActionMenuItems, type ThreadActionMenuState } from "../threadActionMenu.logic";
import { HANDOFF_LINK_ACCESS, handoffLinkBlock, handoffTiles } from "./ThreadHandoffDialog.logic";

const STUDIO = EnvironmentId.make("env-studio");
const BOX = EnvironmentId.make("env-box");
const AIR = EnvironmentId.make("env-air");

const machine = (
  environmentId: EnvironmentId,
  overrides: Partial<LinkableMachine> = {},
): LinkableMachine => ({
  environmentId,
  label: environmentId,
  machine: "laptop",
  connected: true,
  connectOnly: false,
  linked: false,
  saved: { enabled: true, connection: { phase: "connected" } as never },
  urls: ["https://studio.example.ts.net"],
  ...overrides,
});
const option = (environmentId: EnvironmentId, reason: string | null) => ({
  environmentId,
  label: environmentId,
  projectId: null,
  reason,
});

// ViewCode: "Move this chat" lists connected computers beside linked ones, so a link can be
// made from the dialog. A computer the server already lists must never be offered for linking:
// linking again replaces its token and the access the user picked for it.
it("offers a link only for a saved computer the server did not list", () => {
  const tiles = handoffTiles(
    [option(BOX, "The link expired."), option(STUDIO, null)],
    [
      machine(BOX),
      machine(STUDIO),
      machine(AIR, { connected: false }),
      machine(EnvironmentId.make("env-account-only"), { saved: null, connectOnly: true }),
    ],
  );
  expect(tiles.map((tile) => [tile.environmentId, tile.status, tile.unlinked !== null])).toEqual([
    [BOX, "expired", false],
    [STUDIO, "ready", false],
    [AIR, "offline", true],
  ]);
});

it("links at the lowest access a move works over and never without both sessions allowing it", () => {
  expect(HANDOFF_LINK_ACCESS).toBe("approval-required");
  const ready = { canLink: true, canMint: true, machine: machine(AIR) };
  expect(handoffLinkBlock(ready)).toBeNull();
  expect(handoffLinkBlock({ ...ready, canLink: false })).toBe("source_no_access");
  expect(handoffLinkBlock({ ...ready, canMint: false })).toBe("no_access");
  expect(handoffLinkBlock({ ...ready, machine: machine(AIR, { connected: false }) })).toBe(
    "not_connected",
  );
  expect(handoffLinkBlock({ ...ready, machine: machine(AIR, { urls: [] }) })).toBe("no_address");
});

// ViewCode: the menu names the task in the user's words, not "machine" or "continue".
it("calls the menu item Move to another computer", () => {
  const items = buildThreadActionMenuItems({
    canOperate: true,
    branch: null,
    isPinned: false,
    isSettled: false,
    autoSettleEnabled: true,
    isSnoozed: false,
    canSnoozeNow: true,
    isRegeneratingTitle: false,
    isRunning: false,
    hasCompletedRun: true,
    supports: {
      settlement: true,
      autoSettleOptOut: true,
      snooze: true,
      pinning: true,
      titleRegeneration: true,
    },
    snoozePresets: [],
    canContinueElsewhere: true,
  } satisfies ThreadActionMenuState);
  expect(items.find((item) => item.id === "continue-elsewhere")?.label).toBe(
    "Move to another computer…",
  );
});
