import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { PullRequestListEmptyState } from "./PullRequestListEmptyState";
import { PullRequestListUnreadableNotice } from "./PullRequestListUnreadableNotice";

const items = () => page.getByRole("listitem");

it("exposes each unreadable repository reason on demand and can collapse it again", async () => {
  await using _screen = await render(
    <PullRequestListUnreadableNotice
      unavailableProjects={
        new Map([
          ["Work", "Work account cannot access this repository"],
          ["Personal", "Personal account expired"],
        ])
      }
    />,
  );
  expect(items().elements()).toHaveLength(0);
  await page.getByRole("button").click();
  await expect
    .poll(() =>
      items()
        .elements()
        .map((node) => node.textContent),
    )
    .toEqual([
      "Work — Work account cannot access this repository",
      "Personal — Personal account expired",
    ]);
  await page.getByRole("button").click();
  await expect.poll(() => items().elements()).toHaveLength(0);
});

it("shows a repository read failure instead of claiming that a failed search had no matches", async () => {
  await using screen = await render(
    <PullRequestListEmptyState
      query="author:me"
      filtered
      searching={false}
      listErrors={[]}
      hasProjects
      canLoadMore={false}
      loadingMore={false}
      refreshing={false}
      unavailableProjects={new Map([["Work", "Work account cannot access this repository"]])}
      onClearQuery={() => {}}
      onLoadMore={() => {}}
      onRefresh={() => {}}
    />,
  );
  await expect
    .element(
      page.getByRole("listitem").filter({ hasText: "Work account cannot access this repository" }),
    )
    .toBeVisible();
  expect(screen.container.textContent).not.toBe("");
  expect(screen.container.textContent).not.toContain("Nothing matches");
});
