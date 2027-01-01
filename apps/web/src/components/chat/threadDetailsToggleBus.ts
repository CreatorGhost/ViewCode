const EVENT_NAME = "viewcode:toggle-thread-details";

/**
 * Asks the chat in `view` to show or hide its thread details. Whether they dock or pop up
 * depends on that chat's measured width, which only the chat view knows.
 */
export function dispatchToggleThreadDetails(view?: Window): void {
  if (typeof window === "undefined") return;
  (view ?? window).dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeToggleThreadDetails(listener: () => void, view?: Window): () => void {
  if (typeof window === "undefined") return () => {};
  const target = view ?? window;
  target.addEventListener(EVENT_NAME, listener);
  return () => target.removeEventListener(EVENT_NAME, listener);
}
