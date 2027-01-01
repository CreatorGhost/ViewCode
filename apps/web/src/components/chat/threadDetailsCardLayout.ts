import type { PreviewMiniPlayerFrame } from "../preview/previewMiniPlayerLayout";
import { DETAILS_CARD_CLEARANCE } from "./chatCanvasLayout";

export const THREAD_DETAILS_CARD_GAP = 12;
// Adapted from J3 Code (MIT): docked at the edge, the card accepts a narrower chat than a
// floating one would. Three quarters of the chat's usual 40rem minimum.
export const DOCKED_MIN_CHAT_WIDTH = 480;

export function resolveThreadDetailsCardDensity(
  height: number,
  content: { full: number; compact: number },
) {
  if (content.full === 0 || content.full <= height) return "full";
  if (content.compact === 0 || content.compact <= height) return "compact";
  return "essential";
}

export function resolveThreadDetailsCardLayout({
  container,
  narrowestWidth = container.width,
  width,
  lane,
  frame,
  overlapsDetailsCard = false,
  topInset = 0,
}: {
  container: { width: number; height: number };
  // While a panel animates the container, the card fits only if it fits at both ends.
  narrowestWidth?: number;
  /** The measured --thread-details-panel-width, which scales with the interface font size. */
  width: number;
  lane: { padding: number; minChatWidth: number };
  frame: PreviewMiniPlayerFrame | null;
  overlapsDetailsCard?: boolean;
  topInset?: number;
}) {
  const gap = THREAD_DETAILS_CARD_GAP;
  // Adapted from J3 Code (MIT): the card is docked flush with the canvas's end edge, full height.
  const x = container.width - width;
  // The transition ends are sampled once, so a resize mid-animation can leave them
  // wider than the container is now.
  const fitWidth = Math.min(narrowestWidth, container.width);
  const minChatWidth = Math.min(lane.minChatWidth, DOCKED_MIN_CHAT_WIDTH);
  if (fitWidth - width - DETAILS_CARD_CLEARANCE - lane.padding < minChatWidth) return null;
  const y = topInset > 0 ? topInset + gap : 0;
  const height =
    overlapsDetailsCard && frame && frame.x + frame.width > x - gap && frame.x < x + width + gap
      ? Math.min(container.height - y, frame.y - y - gap)
      : container.height - y;
  if (height < 160) return null;
  return {
    x,
    right: 0 as number,
    width,
    y,
    height,
  } as const;
}
