import { useGT } from "gt-react";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import {
  useEffect,
  useLayoutEffect,
  useState,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { ScrollArea } from "../ui/scroll-area";
import { cn } from "../../lib/utils";
import { Popover, PopoverPopup, PopoverCreateHandle } from "../ui/popover";
import { selectThreadPanelOpen, useRightPanelStore } from "../../rightPanelStore";
import { useChatCanvas } from "./ChatCanvasContext";
import {
  THREAD_DETAILS_CARD_GAP,
  resolveThreadDetailsCardDensity,
} from "./threadDetailsCardLayout";
import { observeResize } from "../../lib/observeResize";
import { requestWorkspaceContentFocus, requestWorkspaceFocus } from "../../lib/workspaceFocus";
import {
  getClientSettings,
  updateClientSettings,
  useClientSettings,
  useClientSettingsHydrated,
} from "../../hooks/useSettings";
import { seedDockedThreadDetails } from "./threadDetailsItems";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { XIcon } from "lucide-react";
import { useOwnerWindow } from "../../lib/ownerWindow";

/** `h-9` */
const DOCKED_HEADER_HEIGHT = 36;

// Environment and workspace stay visible at compact density so they remain reachable by scrolling
// without pushing previously compact cards into essential density.
function compactRetainedWorkspaceHeight(element: HTMLElement) {
  const ignoredUnits = new Set<HTMLElement>();
  let total = 0;
  for (const block of element.querySelectorAll<HTMLElement>(
    "[data-thread-details-block-id='environment'], [data-thread-details-block-id='workspace']",
  )) {
    const unit = block.closest<HTMLElement>("[data-thread-details-unit]");
    if (unit && ignoredUnits.has(unit)) continue;
    const hasOtherVisibleBlock =
      unit !== null &&
      Array.from(unit.querySelectorAll<HTMLElement>("[data-thread-details-block-id]")).some(
        (candidate) =>
          candidate.dataset.threadDetailsBlockId !== "environment" &&
          candidate.dataset.threadDetailsBlockId !== "workspace" &&
          candidate.offsetHeight > 0,
      );
    if (unit && !hasOtherVisibleBlock) {
      ignoredUnits.add(unit);
      total += unit.offsetHeight;
    } else {
      total += block.offsetHeight;
    }
  }
  return total;
}

export function ThreadDetailsCard({
  threadRef,
  anchor,
  handle,
  contentKey,
  onContextMenu,
  children,
}: {
  threadRef: ScopedThreadRef;
  anchor: RefObject<Element | null>;
  handle: ReturnType<typeof PopoverCreateHandle>;
  /** Changes when the set of rendered items changes, so cached heights are measured again. */
  contentKey: string;
  onContextMenu?: MouseEventHandler<HTMLDivElement>;
  children: (density: "full" | "compact" | "essential") => ReactNode;
}) {
  const gt = useGT();
  const ownerDocument = useOwnerWindow().document;
  const detailsArea = workspaceAreaProps("details", 3, gt`Thread details`);
  const canvas = useChatCanvas();
  // The canvas reports no placement while ViewCode keeps the card a popover.
  const preferredPlacement = canvas?.preferredDetailsCard ?? null;
  const placement = canvas?.detailsCardPlacement ?? null;
  const mode = placement ? "inline" : "popover";
  const topInset = canvas?.detailsCardTopInset ?? 0;
  // ViewCode: one app-wide choice, not upstream's per-thread `inlineOpen`.
  const inlineOpen = useClientSettings((settings) => settings.threadDetailsDockHidden !== true);
  const popoverOpen = useRightPanelStore((state) =>
    selectThreadPanelOpen(state.threadPanelVisibilityByThreadKey, threadRef, "popover"),
  );
  const measurementKey = `${threadRef.environmentId}:${threadRef.threadId}:${preferredPlacement?.width ?? "popup"}:${contentKey}`;
  const [measurements, setMeasurements] = useState({
    key: measurementKey,
    heights: { full: 0, compact: 0 },
  });
  const contentHeights =
    measurements.key === measurementKey ? measurements.heights : { full: 0, compact: 0 };
  const height = placement?.height ?? Math.max(0, (canvas?.container.height ?? 0) - 52);
  // Docked, the card's title row takes room from the content.
  const density = resolveThreadDetailsCardDensity(
    placement ? height - DOCKED_HEADER_HEIGHT : height,
    contentHeights,
  );
  const measureDetailsCard = canvas?.measureDetailsCard;
  const cardWidth = preferredPlacement?.width;
  // The mode derives from canvas measurements, the preview frame and the
  // inline flag, which live in three stores, so no single write site sees the
  // card leave popover mode. A flag left set would reopen the popover unasked
  // when the card returns to popover mode, so it is cleared.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the popover's open flag in the right panel store when the derived mode turns inline
  useLayoutEffect(() => {
    if (mode !== "inline" || !popoverOpen) return;
    // ViewCode: the popover's flag is cleared; whether the docked card shows stays the user's
    // app-wide choice.
    useRightPanelStore.getState().setThreadPanelOpen(threadRef, "popover", false);
  }, [mode, popoverOpen, threadRef]);
  const [contentElement, setContentElement] = useState<HTMLDivElement | null>(null);
  const { environmentId, threadId } = threadRef;
  // Re-measures when the density or measurement key changes, so each density's
  // height is measured once it renders.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the card's DOM height via ResizeObserver and reports it to the canvas
  useLayoutEffect(() => {
    const element = contentElement;
    if (!element || density === "essential") return;
    const measure = () => {
      const frame = element.closest<HTMLElement>("[data-thread-details-card]");
      const next = element.offsetHeight + (frame ? frame.offsetHeight - frame.clientHeight : 0);
      // PR and issue lists, servers, repositories, tasks, lineage, side chats and automations scroll as they grow.
      // Counting them toward density would hide the section and workspace controls when the user asks to see more.
      const lists = element.querySelectorAll<HTMLElement>(
        "[data-thread-relationships-panel], [data-thread-side-chats-panel], [data-thread-details-pr-list], [data-thread-details-issue-list], [data-thread-automations-panel], [data-thread-details-server-overflow], [data-thread-details-repository-overflow], [data-thread-details-task-list]",
      );
      const fittingHeight = Math.max(
        0,
        next -
          Array.from(lists).reduce((sum, list) => sum + list.offsetHeight, 0) -
          (density === "compact" ? compactRetainedWorkspaceHeight(element) : 0),
      );
      setMeasurements((current) => {
        const heights = current.key === measurementKey ? current.heights : { full: 0, compact: 0 };
        return current.key === measurementKey && heights[density] === fittingHeight
          ? current
          : { key: measurementKey, heights: { ...heights, [density]: fittingHeight } };
      });
      // Only the laid-out DOM knows the full card height, and the canvas keeps preview
      // frames clear of it, so it is reported from this measure effect.
      if (density === "full" && cardWidth !== undefined) {
        measureDetailsCard?.({
          threadRef: { environmentId, threadId },
          width: cardWidth,
          fullContentHeight: next,
        });
      }
    };
    measure();
    return observeResize(element, measure);
  }, [
    contentElement,
    density,
    measurementKey,
    cardWidth,
    measureDetailsCard,
    environmentId,
    threadId,
  ]);
  const shownDocked = placement !== null && inlineOpen;
  const settingsHydrated = useClientSettingsHydrated();
  // The card docks by default, also on installs that predate docking, so no click handler sees
  // the first time it shows.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records in client settings that the docked card has been shown, turning its optional rows on that once
  useEffect(() => {
    if (!shownDocked || !settingsHydrated) return;
    const patch = seedDockedThreadDetails(getClientSettings());
    if (patch) void updateClientSettings(patch);
  }, [shownDocked, settingsHydrated]);
  const hideDocked = (event: { currentTarget: Element }) => {
    if (
      event.currentTarget
        .closest('[data-workspace-area="details"]')
        ?.contains(ownerDocument.activeElement)
    )
      requestWorkspaceContentFocus(ownerDocument);
    void updateClientSettings({ threadDetailsDockHidden: true });
  };
  const card = (
    <div
      // Adapted from J3 Code (MIT): docked, the card is a full-height column with one edge line.
      className={cn(
        "isolate contain-paint grid max-h-full overflow-hidden",
        mode === "inline"
          ? "h-full grid-rows-[auto_minmax(0,1fr)] border-s border-border/70"
          : "dropdown-glass max-h-[min(calc(100dvh-6.5rem),calc(var(--available-height,100dvh)-1rem))] grid-rows-[minmax(0,1fr)] rounded-2xl",
      )}
      style={placement ? { maxHeight: height } : undefined}
      onContextMenu={onContextMenu}
      data-thread-details-card
    >
      {mode === "inline" ? (
        <div className="flex h-9 items-center justify-between gap-2 ps-3.5 pe-1.5">
          <h2 className="min-w-0 truncate text-xs font-medium text-muted-foreground select-none">
            {gt`Thread details`}
          </h2>
          <ThreadDetailsControl
            part="icon"
            tone="muted"
            aria-label={gt`Hide thread details`}
            onClick={hideDocked}
          >
            <XIcon aria-hidden className="size-3.5" />
          </ThreadDetailsControl>
        </div>
      ) : null}
      <ScrollArea scrollFade className="min-h-0">
        <div ref={setContentElement}>{children(density)}</div>
      </ScrollArea>
    </div>
  );
  return (
    <Popover
      handle={handle}
      open={mode === "popover" && popoverOpen}
      onOpenChange={(open, details) => {
        // Escape during a block drag cancels the drag, which listens on the document.
        if (
          !open &&
          details.reason === "escape-key" &&
          details.event.target instanceof Element &&
          details.event.target.closest("[aria-roledescription='sortable'][aria-pressed='true']")
        ) {
          details.cancel();
          details.allowPropagation();
          return;
        }
        const target =
          details.reason === "focus-out"
            ? (details.event as FocusEvent).relatedTarget
            : details.reason === "outside-press"
              ? details.event.target
              : null;
        if (!open && target instanceof Element && target.closest("[data-thread-find-bar]")) {
          details.cancel();
          return;
        }
        useRightPanelStore.getState().setThreadPanelOpen(threadRef, "popover", open);
      }}
    >
      {placement && inlineOpen ? (
        <aside
          {...detailsArea}
          data-workspace-focus-key={`details:${threadRef.environmentId}:${threadRef.threadId}`}
          // Skip the return transition to avoid overlapping the rising preview.
          className={cn(
            "absolute z-20",
            topInset > 0 && "transition-[top] duration-150 ease-out motion-reduce:transition-none",
          )}
          style={{
            right: placement.right,
            top: placement.y,
            width: placement.width,
            height,
          }}
          data-density={density}
          data-thread-details-panel="inline"
        >
          {card}
        </aside>
      ) : null}
      {/* Rendered in both modes: base-ui keeps a popup that unmounts mid-open
          mounted, because its exit animation never finishes. Staying in the tree
          lets it close cleanly when the card switches inline. */}
      <PopoverPopup
        {...(mode === "popover" ? detailsArea : {})}
        role="dialog"
        data-workspace-focus-key={`details:${threadRef.environmentId}:${threadRef.threadId}`}
        initialFocus={() => {
          requestWorkspaceFocus({ area: "details" }, ownerDocument);
          return false;
        }}
        anchor={anchor}
        align="end"
        // Account for the find panel's 8px card padding.
        alignOffset={THREAD_DETAILS_CARD_GAP - 8}
        collisionAvoidance={{ side: "shift", align: "shift", fallbackAxisSide: "none" }}
        side="bottom"
        sideOffset={topInset}
        variant="panel"
        padding="none"
      >
        {mode === "popover" ? (
          <div data-density={density} data-thread-details-panel="popover">
            {card}
          </div>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
