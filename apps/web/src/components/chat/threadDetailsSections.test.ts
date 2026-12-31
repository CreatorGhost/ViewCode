import { describe, expect, it } from "vite-plus/test";

import { resolveThreadDetailsOrder } from "./threadDetailsItems";
import { moveThreadDetailsSectionBlock, threadDetailsSections } from "./threadDetailsSections";

const DEFAULT_ORDER = resolveThreadDetailsOrder({ threadDetailsOrder: [] });
const ids = (order: Parameters<typeof threadDetailsSections>[0]) =>
  threadDetailsSections(order).map((section) => section.id);

describe("threadDetailsSections", () => {
  it("gathers Environment and Usage, even when the saved order splits them", () => {
    const sections = threadDetailsSections(["context", "environment", "servers", "usage", "git"]);
    expect(sections.map(({ title, blocks }) => [title, blocks])).toEqual([
      ["Usage", ["context", "usage"]],
      ["Environment", ["environment", "git"]],
      [null, ["servers"]],
    ]);
  });
});

describe("moveThreadDetailsSectionBlock", () => {
  it("moves one row within its section", () => {
    const order = moveThreadDetailsSectionBlock(DEFAULT_ORDER, "machineLoad", "usage");
    expect(order.slice(-3)).toEqual(["context", "machineLoad", "usage"]);
    expect(ids(order)).toEqual(ids(DEFAULT_ORDER));
  });

  it("takes the whole section when the row is dropped on another one", () => {
    const order = moveThreadDetailsSectionBlock(DEFAULT_ORDER, "context", "openIn");
    expect(ids(order).slice(0, 2)).toEqual(["section-usage", "section-environment"]);
    expect(order.slice(0, 3)).toEqual(["context", "usage", "machineLoad"]);
  });

  it("returns to the default order, saved as empty", () => {
    const order = moveThreadDetailsSectionBlock(DEFAULT_ORDER, "context", "environment");
    expect(moveThreadDetailsSectionBlock(order, "context", "tasks")).toEqual([]);
  });
});
