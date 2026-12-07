/**
 * The picker preload runs in its own JavaScript world; PageWorld.ts holds what must run in the page's.
 * `safeDialogs=true`: a page's `alert` opens a native sheet that blocks the whole ViewCode window, so
 * a page looping `alert(); location.reload()` left no way to close its tab. This offers "Prevent
 * additional dialogs" from the second dialog on.
 */
export const PREVIEW_WEBVIEW_PREFERENCES =
  "contextIsolation=true,sandbox=true,nodeIntegration=false,safeDialogs=true";
