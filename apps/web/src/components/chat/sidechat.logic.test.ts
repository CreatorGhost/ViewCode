import { describe, expect, it } from "vite-plus/test";

import {
  followsAfterScroll,
  isPinnedToBottom,
  sidechatCanSubmit,
  sidechatDraftAfterSend,
} from "./sidechat.logic";

describe("isPinnedToBottom", () => {
  it("is true only within a few pixels of the bottom edge", () => {
    expect(isPinnedToBottom({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 })).toBe(true);
    expect(isPinnedToBottom({ scrollHeight: 1000, clientHeight: 400, scrollTop: 590 })).toBe(true);
    expect(isPinnedToBottom({ scrollHeight: 1000, clientHeight: 400, scrollTop: 300 })).toBe(false);
  });
});

describe("followsAfterScroll", () => {
  const at = (scrollTop: number) => ({ scrollHeight: 1000, clientHeight: 400, scrollTop });

  it("stops following when the reader scrolls up while a follow frame is pending", () => {
    expect(
      followsAfterScroll({
        following: true,
        framePending: true,
        previousTop: 600,
        scroller: at(300),
      }),
    ).toBe(false);
  });

  it("keeps following through its own write and growing content", () => {
    // The content grew under a pending frame: no longer at the bottom, but not the reader's doing.
    expect(
      followsAfterScroll({
        following: true,
        framePending: true,
        previousTop: 500,
        scroller: at(500),
      }),
    ).toBe(true);
    expect(
      followsAfterScroll({
        following: false,
        framePending: false,
        previousTop: 300,
        scroller: at(600),
      }),
    ).toBe(true);
  });
});

describe("the dock's composer", () => {
  it("puts a question that was not sent back, unless something new was typed", () => {
    const text = "Why did the build fail?";
    expect(sidechatDraftAfterSend({ sent: false, text, current: "" })).toBe(text);
    expect(sidechatDraftAfterSend({ sent: false, text, current: "Never mind" })).toBe("Never mind");
    expect(sidechatDraftAfterSend({ sent: true, text, current: "" })).toBe("");
  });

  it("does not send on a read-only connection, or while empty, sending or running", () => {
    const ready = { text: "Why?", sending: false, running: false, canOperate: true };
    expect(sidechatCanSubmit(ready)).toBe(true);
    expect(sidechatCanSubmit({ ...ready, canOperate: false })).toBe(false);
    expect(sidechatCanSubmit({ ...ready, text: "  " })).toBe(false);
    expect(sidechatCanSubmit({ ...ready, sending: true })).toBe(false);
    expect(sidechatCanSubmit({ ...ready, running: true })).toBe(false);
  });
});
