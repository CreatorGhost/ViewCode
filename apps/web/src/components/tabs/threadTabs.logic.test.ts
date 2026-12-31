import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { describe, expect, it } from "vite-plus/test";

import {
  adjacentThreadTab,
  closeThreadTab,
  MAX_OPEN_THREAD_TABS,
  openThreadTab,
  pruneThreadTabs,
  resolveThreadTabCommand,
  threadTabTitle,
  touchRecentView,
  threadTabsThatFit,
  visibleThreadTabs,
} from "./threadTabs.logic";

describe("open and close", () => {
  it("opens next to the active tab and never duplicates", () => {
    expect(openThreadTab(["a", "b", "c"], "x", "a")).toEqual(["a", "x", "b", "c"]);
    expect(openThreadTab(["a", "b"], "b", "a")).toEqual(["a", "b"]);
    expect(openThreadTab(["a"], "x", null)).toEqual(["a", "x"]);
  });

  it("drops the oldest tab past the cap", () => {
    const full = Array.from({ length: MAX_OPEN_THREAD_TABS }, (_, i) => `t${i}`);
    const next = openThreadTab(full, "new", null);
    expect(next).toHaveLength(MAX_OPEN_THREAD_TABS);
    expect(next).not.toContain("t0");
    expect(next.at(-1)).toBe("new");
  });

  it("activates the right neighbour, then the left, when the active tab closes", () => {
    expect(closeThreadTab(["a", "b", "c"], "b", "b")).toEqual({
      tabs: ["a", "c"],
      nextActiveKey: "c",
    });
    expect(closeThreadTab(["a", "b"], "b", "b")).toEqual({ tabs: ["a"], nextActiveKey: "a" });
    expect(closeThreadTab(["a"], "a", "a")).toEqual({ tabs: [], nextActiveKey: null });
    expect(closeThreadTab(["a", "b"], "a", "b")).toEqual({ tabs: ["b"], nextActiveKey: "b" });
  });
});

describe("adjacentThreadTab", () => {
  it("wraps both ways and needs two tabs", () => {
    expect(adjacentThreadTab(["a", "b", "c"], "c", "next")).toBe("a");
    expect(adjacentThreadTab(["a", "b", "c"], "a", "previous")).toBe("c");
    expect(adjacentThreadTab(["a"], "a", "next")).toBeNull();
    expect(adjacentThreadTab(["a", "b"], null, "next")).toBe("a");
  });
});

describe("recent views", () => {
  it("keeps most recent first and collapses repeats", () => {
    expect(touchRecentView(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    expect(touchRecentView(["a"], "a")).toEqual(["a"]);
  });
});

describe("pruneThreadTabs", () => {
  const tabs = { local: ["local:a", "local:gone"], remote: ["remote:x"] };

  it("only prunes environments whose live thread list has loaded", () => {
    const keep = (key: string) => key === "local:a";
    expect(pruneThreadTabs(tabs, new Set(["local"]), keep)).toEqual({
      local: ["local:a"],
      remote: ["remote:x"],
    });
  });

  it("returns the same record when nothing goes", () => {
    expect(pruneThreadTabs(tabs, new Set(), () => false)).toBe(tabs);
    expect(pruneThreadTabs(tabs, new Set(["local", "remote"]), () => true)).toBe(tabs);
  });
});

describe("resolveThreadTabCommand", () => {
  const closeTab = {
    key: "w",
    code: "KeyW",
    metaKey: false,
    ctrlKey: true,
    shiftKey: false,
    altKey: true,
  };
  const options = (terminalFocus: boolean) => ({ platform: "Linux", context: { terminalFocus } });

  it("honours when clauses, so the terminal keeps mod+alt+w", () => {
    expect(resolveThreadTabCommand(closeTab, DEFAULT_RESOLVED_KEYBINDINGS, options(false))).toBe(
      "tab.close",
    );
    expect(
      resolveThreadTabCommand(closeTab, DEFAULT_RESOLVED_KEYBINDINGS, options(true)),
    ).toBeNull();
  });
});

describe("threadTabTitle", () => {
  it("names a child agent's lead first", () => {
    expect(threadTabTitle("sol-tuning-api", "Printer Setup")).toEqual({
      lead: "Printer Setup",
      title: "sol-tuning-api",
      full: "Printer Setup › sol-tuning-api",
    });
  });

  it("is just the title without a loaded or named lead", () => {
    for (const lead of [null, undefined, "", "  "]) {
      expect(threadTabTitle("sol-tuning-api", lead)).toEqual({
        lead: null,
        title: "sol-tuning-api",
        full: "sol-tuning-api",
      });
    }
  });
});

describe("visibleThreadTabs", () => {
  const tabs = ["a", "b", "c", "d", "e", "f", "g", "h"];
  it("shows every tab under the cap", () => {
    expect(visibleThreadTabs(["a", "b"], "b", 6)).toEqual({ visible: ["a", "b"], overflow: [] });
  });
  it("overflows the tabs past the cap in strip order", () => {
    expect(visibleThreadTabs(tabs, "b", 6)).toEqual({
      visible: ["a", "b", "c", "d", "e", "f"],
      overflow: ["g", "h"],
    });
  });
  it("gives the active tab the last visible slot when it sits past the cap", () => {
    expect(visibleThreadTabs(tabs, "h", 6)).toEqual({
      visible: ["a", "b", "c", "d", "e", "h"],
      overflow: ["f", "g"],
    });
  });
});

describe("threadTabsThatFit", () => {
  it("folds tabs into the menu as the strip narrows, down to the active tab alone", () => {
    expect(threadTabsThatFit(1000)).toBe(6);
    expect(threadTabsThatFit(344)).toBe(3);
    expect(threadTabsThatFit(144)).toBe(1);
    expect(threadTabsThatFit(123)).toBe(0);
    expect(threadTabsThatFit(0)).toBe(6);
  });
});
