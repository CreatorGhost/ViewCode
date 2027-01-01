export const THREAD_FEED_MAINTAIN_SCROLL_AT_END = {
  animated: false,
  on: { dataChange: true, itemLayout: true, layout: true },
} as const;

// Re-arm end following only at the end itself: a release short of it, such as pulling to
// load earlier activity, must not snap back to the end.
export const THREAD_FEED_MAINTAIN_SCROLL_AT_END_THRESHOLD = 0;

/** Always on: the list holds the reader's place and the end through the same pass, so a row
 * removed above a following reader strands them at the top when place holding is off. */
export const THREAD_FEED_END_FOLLOW_PROPS = {
  maintainScrollAtEnd: THREAD_FEED_MAINTAIN_SCROLL_AT_END,
  maintainScrollAtEndThreshold: THREAD_FEED_MAINTAIN_SCROLL_AT_END_THRESHOLD,
  maintainVisibleContentPosition: true,
} as const;
