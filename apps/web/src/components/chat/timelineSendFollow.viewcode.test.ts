// @effect-diagnostics nodeBuiltinImport:off - a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { timelineHasUserMessage } from "./timelineSendFollow";
import { navigationReleasesFollow } from "./timelineViewport";

const chatView = () =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, "..", "ChatView.tsx"), "utf8");

// ViewCode guard: the timeline anchors only a thread's first message, and a follow-up relies on
// end-following, which re-pins only within a viewport of the end. A reader left above the end by
// the previous anchored reply stayed there after sending, and Scroll to end stayed hidden because
// neither the send nor a wheel down counted as leaving the end.
describe("timeline follows a follow-up send (ViewCode)", () => {
  it("tells a follow-up from a thread's first message", () => {
    const user = { kind: "message", message: { role: "user" } };
    const assistant = { kind: "message", message: { role: "assistant" } };
    expect(timelineHasUserMessage([])).toBe(false);
    expect(timelineHasUserMessage([assistant, { kind: "work" }])).toBe(false);
    expect(timelineHasUserMessage([user, assistant])).toBe(true);
  });

  // Every send path reaches the list through the anchor ChatView hands useComposerSend.
  it("moves to the end on a follow-up send", () => {
    const source = chatView();
    expect(source).toMatch(/timelineHasUserMessage\(timelineEntries\)\) \{\n\s+scrollToEnd\(\);/);
    expect(source).toContain("anchorNewTurn: anchorSentTurn,");
  });

  it("counts a wheel down a reply above the end as the reader's scroll", () => {
    const viewport = (awayFromEnd: boolean) => ({
      contentScrollsUp: () => true,
      awayFromEnd: () => awayFromEnd,
    });
    const down = { source: "wheel", direction: "down" } as const;
    expect(navigationReleasesFollow(down, viewport(true))).toBe(true);
    expect(navigationReleasesFollow(down, viewport(false))).toBe(false);
  });
});
