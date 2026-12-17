import { useLayoutEffect, useRef, useState } from "react";

import { type ResizableWidthHandlers, useResizableWidth } from "./useResizableWidth";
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
  const size = useResizableWidth({
    storageKey: options.widthStorageKey ?? PREVIEW_PANEL_WIDTH_STORAGE_KEY,
    defaultWidth: options.defaultWidth ?? PREVIEW_PANEL_DEFAULT_WIDTH,
    minWidth: PREVIEW_PANEL_MIN_WIDTH,
    maxWidth,
    edge: "left",
  });
  const rowRef = useRef<HTMLElement | null>(null);
  const dragging = useRef(false);
  // The row observer outlives the render that attached it, so it reads the stored width here.
  const desiredWidth = useRef(size.desiredWidth);
  const remeasure = () =>
    setMaxWidth(getPreviewPanelMaxWidth(window.innerWidth, rowRef.current?.clientWidth));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a newly stored width (a thread switch, a drag) is clamped against the live cap before paint
  useLayoutEffect(() => {
    desiredWidth.current = size.desiredWidth;
    if (rowRef.current !== null) {
      setMaxWidth(getPreviewPanelMaxWidth(window.innerWidth, rowRef.current.clientWidth));
    }
  }, [size.desiredWidth]);
  const observeRow = (host: HTMLElement) => {
    const row = container ?? (enabled ? host.parentElement : null) ?? null;
    // The panel's own window: a thread pop-out has its own width.
    const view = host.ownerDocument.defaultView ?? window;
    rowRef.current = row;
    const cap = () => getPreviewPanelMaxWidth(view.innerWidth, row?.clientWidth);
    // The row resizes every frame of a sidebar slide, and so does the cap once the row is the
    // binding limit. The cap only matters when it clamps the panel's stored width, so a move
    // that leaves that width unclamped either way is not stored: storing it re-rendered the
    // panel's owner (ChatView) on every frame. Compared against the stored width, not the
    // clamped one: a cap that once bit would otherwise never be allowed to let go.
    const measure = () => {
      const next = cap();
      setMaxWidth((current) =>
        !dragging.current && keepsPanelUnclamped(current, next, desiredWidth.current)
          ? current
          : next,
      );
    };
    // Ref callbacks run before paint, so the persisted width is clamped without an over-wide
    // flash on mount.
    setMaxWidth(cap());
    let frame = 0;
    const onResize = () => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    view.addEventListener("resize", onResize);
    const stopObserving = row ? observeResize(row, measure) : undefined;
    return () => {
      view.removeEventListener("resize", onResize);
      if (frame !== 0) window.cancelAnimationFrame(frame);
      stopObserving?.();
      if (rowRef.current === row) rowRef.current = null;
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
        // A skipped cap (above) is caught up before the drag's clamp reads it, and every cap
        // is stored while the drag lasts: the dragged width is not the stored one.
        dragging.current = true;
        remeasure();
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
