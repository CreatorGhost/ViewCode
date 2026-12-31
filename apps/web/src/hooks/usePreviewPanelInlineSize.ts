import { useLayoutEffect, useRef, useState } from "react";

import { useStableCallback } from "./useStableCallback";
import { type ResizableWidthHandlers, useResizableWidth } from "./useResizableWidth";
import { THREAD_MAIN_CONTENT_MIN_WIDTH } from "../components/threadSidebarWidth";
import { observeResize } from "../lib/observeResize";

export interface PreviewPanelInlineSize {
  readonly width: number;
  readonly handlers: ResizableWidthHandlers;
  /** Ref-callback body for the panel host: measures the row the panel shares. */
  readonly observeRow: (host: HTMLElement) => () => void;
}

const PREVIEW_PANEL_WIDTH_STORAGE_KEY = "t3code:preview-panel-width";
const PREVIEW_PANEL_MIN_WIDTH = 360;
const PREVIEW_PANEL_MAX_WIDTH_FRACTION = 0.7;
/** Below this, the sibling chat column's composer overflows. */
const SIBLING_COLUMN_MIN_WIDTH = 360;
const PREVIEW_PANEL_DEFAULT_WIDTH = 540;

export function usePreviewPanelInlineSize(
  options: {
    readonly enabled?: boolean | undefined;
    readonly widthStorageKey?: string | undefined;
    readonly defaultWidth?: number | undefined;
    readonly container?: HTMLElement | null | undefined;
  } = {},
): PreviewPanelInlineSize {
  const enabled = options.enabled ?? true;
  const container = options.container;
  const [maxWidth, setMaxWidth] = useState(() =>
    getPreviewPanelMaxWidth(typeof window === "undefined" ? 1280 : window.innerWidth),
  );
  const [comfortableWidth, setComfortableWidth] = useState(Infinity);
  // A default that follows the window may shrink with it, but not grow.
  const nextDefaultWidth = options.defaultWidth ?? PREVIEW_PANEL_DEFAULT_WIDTH;
  const [defaultWidth, setDefaultWidth] = useState(nextDefaultWidth);
  if (nextDefaultWidth < defaultWidth) setDefaultWidth(nextDefaultWidth);
  const size = useResizableWidth({
    storageKey: options.widthStorageKey ?? PREVIEW_PANEL_WIDTH_STORAGE_KEY,
    defaultWidth,
    minWidth: PREVIEW_PANEL_MIN_WIDTH,
    maxWidth,
    // A narrow row still fits the default beside a smaller column.
    softMaxWidth: Math.max(defaultWidth, comfortableWidth),
    edge: "left",
  });
  const { keepWidth } = size;
  const measured = useRef<{ readonly view: Window; readonly rowWidth: number | undefined } | null>(
    null,
  );
  const dragging = useRef(false);
  // The row observer outlives the render that attached it, so it reads the stored width here.
  const desiredWidth = useRef(size.desiredWidth);
  // The row and its caps change every frame of a sidebar slide, and storing a cap re-renders the
  // panel's owner (ChatView). So a cap is stored only when it clamps the stored width: not the
  // clamped one, or a cap that once bit could never let go. A drag's width is not stored yet.
  const storeCaps = useStableCallback((storeAll: boolean) => {
    if (measured.current === null) return;
    const { view, rowWidth } = measured.current;
    const store = (next: number) => (current: number) =>
      !storeAll && keepsPanelUnclamped(current, next, desiredWidth.current) ? current : next;
    const nextMaxWidth = getPreviewPanelMaxWidth(view.innerWidth, rowWidth);
    setMaxWidth(store(nextMaxWidth));
    if (rowWidth === undefined) return;
    // Past the hard cap it changes nothing.
    setComfortableWidth(
      store(Math.min(nextMaxWidth, Math.floor(rowWidth) - THREAD_MAIN_CONTENT_MIN_WIDTH)),
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a newly stored width (a thread switch, a drag) is clamped against the live caps before paint
  useLayoutEffect(() => {
    desiredWidth.current = size.desiredWidth;
    storeCaps(true);
  }, [size.desiredWidth, storeCaps]);
  const observeRow = (host: HTMLElement) => {
    const row = container ?? (enabled ? host.parentElement : null) ?? null;
    // The panel's own window: a thread pop-out has its own width.
    const view = host.ownerDocument.defaultView ?? window;
    let viewportWidth = Infinity;
    const update = (rowWidth: number | undefined) => {
      viewportWidth = view.innerWidth;
      measured.current = { view, rowWidth };
      storeCaps(dragging.current);
    };
    let frame = 0;
    const onResize = () => {
      // Runs before the wider row is measured, while the old width is still rendered.
      if (view.innerWidth > viewportWidth) keepWidth();
      if (frame !== 0) return;
      frame = view.requestAnimationFrame(() => {
        frame = 0;
        update(measured.current?.rowWidth);
      });
    };
    view.addEventListener("resize", onResize);
    // The first observation is flushed before paint, so the width is clamped without an
    // over-wide flash and without forcing layout from the ref callback (a row clientWidth read).
    let stopObserving: (() => void) | undefined;
    if (row) {
      stopObserving = observeResize(row, (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        update(entry.contentRect.width);
      });
    } else {
      update(undefined);
    }
    return () => {
      view.removeEventListener("resize", onResize);
      if (frame !== 0) view.cancelAnimationFrame(frame);
      stopObserving?.();
      measured.current = null;
    };
  };
  const endDrag =
    <E>(handler: (event: E) => void) =>
    (event: E) => {
      dragging.current = false;
      handler(event);
    };
  return {
    width: size.width,
    handlers: {
      ...size.handlers,
      onPointerDown: (event) => {
        // A skipped cap (above) is caught up before the drag's clamp reads it.
        dragging.current = true;
        storeCaps(true);
        size.handlers.onPointerDown(event);
      },
      onPointerUp: endDrag(size.handlers.onPointerUp),
      onPointerCancel: endDrag(size.handlers.onPointerCancel),
      onLostPointerCapture: endDrag(size.handlers.onLostPointerCapture),
    },
    observeRow,
  };
}

function keepsPanelUnclamped(current: number, next: number, desired: number): boolean {
  return current === next || (next >= desired && current >= desired);
}

function getPreviewPanelMaxWidth(viewportWidth: number, containerWidth?: number): number {
  const fractionCap = Math.floor(viewportWidth * PREVIEW_PANEL_MAX_WIDTH_FRACTION);
  const containerCap =
    containerWidth === undefined ? Infinity : Math.floor(containerWidth) - SIBLING_COLUMN_MIN_WIDTH;
  // Keep max >= min; an inverted clamp would overwrite the saved width on drag end.
  return Math.max(PREVIEW_PANEL_MIN_WIDTH, Math.min(fractionCap, containerCap));
}
