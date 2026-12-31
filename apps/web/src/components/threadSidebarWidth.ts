export const THREAD_SIDEBAR_WIDTH_STORAGE_KEY = "chat_thread_sidebar_width";
// ViewCode: rows carry a status and a provider column after the title.
const THREAD_SIDEBAR_DEFAULT_WIDTH = 18 * 16;
const THREAD_SIDEBAR_MIN_WIDTH_REM = 13;
export const THREAD_SIDEBAR_MIN_WIDTH = THREAD_SIDEBAR_MIN_WIDTH_REM * 16;
export const THREAD_MAIN_CONTENT_MIN_WIDTH = 40 * 16;

// The sidebar's rows and footer are sized in rem, so a larger interface font needs a wider minimum.
export function resolveThreadSidebarMinimumWidth(
  brandWidth: number,
  interfaceFontSize: number,
): number {
  return Math.max(
    THREAD_SIDEBAR_MIN_WIDTH,
    THREAD_SIDEBAR_MIN_WIDTH_REM * interfaceFontSize,
    Math.ceil(brandWidth),
  );
}

export function resolveThreadSidebarMaximumWidth(
  viewportWidth: number,
  minimumWidth = THREAD_SIDEBAR_MIN_WIDTH,
): number {
  return Math.max(minimumWidth, Math.floor(viewportWidth) - THREAD_MAIN_CONTENT_MIN_WIDTH);
}

export function clampThreadSidebarWidth(
  width: number,
  minimumWidth: number,
  maximumWidth: number,
): number {
  return Math.min(maximumWidth, Math.max(minimumWidth, width));
}

export function resolveInitialThreadSidebarWidth(
  storedWidth: number | null,
  /** ViewCode: the width beside the rail (`threadLayoutWidth`), so a narrow window keeps main. */
  viewportWidth?: number,
): number {
  const preferredWidth =
    storedWidth === null
      ? THREAD_SIDEBAR_DEFAULT_WIDTH
      : Math.max(THREAD_SIDEBAR_MIN_WIDTH, storedWidth);
  return viewportWidth === undefined
    ? preferredWidth
    : Math.min(preferredWidth, resolveThreadSidebarMaximumWidth(viewportWidth));
}

/** The always-visible AppRail strip left of the sidebar (`w-12`, `--app-rail-width: 3rem`). */
export const APP_RAIL_WIDTH = 3 * 16;
/**
 * Below this viewport width the rail, a minimum sidebar and a minimum main column no
 * longer fit side by side, so the thread sidebar becomes an overlay sheet instead.
 */
export const THREAD_SIDEBAR_OVERLAY_BREAKPOINT =
  APP_RAIL_WIDTH + THREAD_SIDEBAR_MIN_WIDTH + THREAD_MAIN_CONTENT_MIN_WIDTH;

/**
 * The width the thread sidebar and the main column share: the window less the rail. The
 * width helpers above take this, not the window width, or a narrow window squeezes main.
 */
export function threadLayoutWidth(viewportWidth: number): number {
  return viewportWidth - APP_RAIL_WIDTH;
}
