/** Whether a scroller sits at (or within a few pixels of) its bottom edge. */
export function isPinnedToBottom(
  scroller: Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">,
  tolerancePx = 24,
): boolean {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= tolerancePx;
}

/**
 * Whether the transcript keeps following new output after a scroll event. While a follow
 * frame is pending, a scroll that did not move up is the dock's own write or the content
 * growing; one that moved up is the reader, even then.
 */
export function followsAfterScroll(input: {
  readonly following: boolean;
  readonly framePending: boolean;
  readonly previousTop: number;
  readonly scroller: Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">;
}): boolean {
  if (input.framePending && input.scroller.scrollTop >= input.previousTop) return input.following;
  return isPinnedToBottom(input.scroller);
}

/** Whether the dock may send what is typed. A read-only connection's ask would only fail. */
export function sidechatCanSubmit(input: {
  readonly text: string;
  readonly sending: boolean;
  readonly running: boolean;
  readonly canOperate: boolean;
}): boolean {
  return input.text.trim().length > 0 && !input.sending && !input.running && input.canOperate;
}

/**
 * The composer's text once a send settles: a question that was not sent goes back, unless
 * something new was typed meanwhile.
 */
export function sidechatDraftAfterSend(input: {
  readonly sent: boolean;
  readonly text: string;
  readonly current: string;
}): string {
  return input.sent || input.current.trim().length > 0 ? input.current : input.text;
}
