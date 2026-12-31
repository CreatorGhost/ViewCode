import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_KEYBINDINGS } from "./keybindings.ts";

// Upstream T3 Code binds Ctrl+Tab to thread.next (sidebar order). ViewCode keeps it on the
// recent-chat switcher alone, so one key press never does two things.
describe("ViewCode Ctrl+Tab default", () => {
  it.each([
    ["ctrl+tab", "thread.recent.next"],
    ["ctrl+shift+tab", "thread.recent.previous"],
  ])("%s belongs to %s and nothing else", (key, command) => {
    expect(DEFAULT_KEYBINDINGS.filter((rule) => rule.key === key)).toEqual([
      { key, command, when: "isDesktop" },
    ]);
  });

  it("keeps sidebar-order navigation on its other default keys", () => {
    const keysOf = (command: string) =>
      DEFAULT_KEYBINDINGS.filter((rule) => rule.command === command).map((rule) => rule.key);
    expect(keysOf("thread.next")).toEqual(["mod+shift+]"]);
    expect(keysOf("thread.previous")).toEqual(["mod+shift+["]);
  });
});
