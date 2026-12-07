import { describe, expect, it } from "vite-plus/test";

import { foldSearchQuery, rankSearchItems, scoreThreadSearch } from "./paletteSearch.ts";
import type { ThreadSearchSubject } from "./paletteSearch.ts";

const NOW = Date.UTC(2026, 9, 23);

function rankTitles(query: string, threads: ReadonlyArray<ThreadSearchSubject>): string[] {
  const normalized = foldSearchQuery(query);
  return rankSearchItems(threads, (subject, options) =>
    scoreThreadSearch(normalized, subject, NOW, options),
  ).map(({ item }) => item.title);
}

// ViewCode names worktree branches `vc/...`, and threads from before the rename keep `t3/...`.
// Neither prefix may make every thread match a query that starts with it.
describe("thread search ignores ViewCode's worktree branch prefixes", () => {
  const busy = { activityAt: NOW, opens: { openedAt: NOW, score: 6, picks: [] } };

  it.each(["vc", "t3"])("ranks a title over a %s/ branch", (prefix) => {
    expect(
      rankTitles(`${prefix} connect`, [
        { title: "Diagnose Connect provisioning failures", ...busy, branch: `${prefix}/connect` },
        { title: `${prefix.toUpperCase()} Connect review`, activityAt: NOW - 1 },
      ])[0],
    ).toBe(`${prefix.toUpperCase()} Connect review`);
  });

  it("does not match a thread by the prefix alone", () => {
    const subject = { title: "Trim model lists", activityAt: NOW, branch: "vc/trim-models" };
    expect(scoreThreadSearch(foldSearchQuery("vc"), subject, NOW)).toBeNull();
    expect(scoreThreadSearch(foldSearchQuery("trim"), subject, NOW)).not.toBeNull();
  });
});
