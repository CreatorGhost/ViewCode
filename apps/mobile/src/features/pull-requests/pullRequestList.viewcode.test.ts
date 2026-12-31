import { describe, expect, it } from "vite-plus/test";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestListEntry, PullRequestListResult } from "@t3tools/contracts/pullRequest";

import {
  DEFAULT_PR_LIST_CONTROLS,
  filterPullRequestList,
  groupPullRequestListByProject,
  mergeEnvironmentPullRequestPages,
  pullRequestListHead,
  pullRequestListRowsAreEqual,
} from "./pullRequestList";

// Guards ViewCode's per-project folding and fork-upstream grouping of the phone's PR list.
function entry(number: number, patch: Partial<PullRequestListEntry> = {}): PullRequestListEntry {
  return {
    number,
    host: "github.com",
    repository: "org/repo",
    projectId: "project" as PullRequestListEntry["projectId"],
    projectTitle: "Project",
    title: `Change ${number}`,
    updatedAt: `2026-10-${String(number).padStart(2, "0")}T00:00:00Z`,
    labels: [],
    ...patch,
  } as PullRequestListEntry;
}

describe("groupPullRequestListByProject", () => {
  const environmentId = EnvironmentId.make("mac");
  const scoped = (number: number, project: string) => ({
    ...entry(number, {
      projectId: project as PullRequestListEntry["projectId"],
      projectTitle: project,
    }),
    environmentId,
  });
  const labelOf = (row: { readonly projectTitle: string }) => row.projectTitle;
  const shape = (items: ReturnType<typeof groupPullRequestListByProject>) =>
    items.map((item) =>
      item.kind === "project"
        ? `${item.collapsed ? "+" : "-"}${item.label} ${item.count}`
        : `#${item.entry.number}`,
    );

  it("heads each project, newest project first, rows in the order they came", () => {
    const rows = [scoped(3, "sutra"), scoped(9, "mantis"), scoped(5, "sutra"), scoped(1, "mantis")];
    expect(shape(groupPullRequestListByProject(rows, labelOf, new Set()))).toEqual([
      "-mantis 2",
      "#9",
      "#1",
      "-sutra 2",
      "#3",
      "#5",
    ]);
  });

  it("keeps a collapsed project's header and count, without its rows", () => {
    const rows = [scoped(9, "mantis"), scoped(3, "sutra"), scoped(1, "mantis")];
    expect(shape(groupPullRequestListByProject(rows, labelOf, new Set(["mac:mantis"])))).toEqual([
      "+mantis 2",
      "-sutra 1",
      "#3",
    ]);
  });

  it("heads a fork's upstream rows apart from its own, saying they are the upstream's", () => {
    const fork = (number: number, repository: string, upstream?: true) => ({
      ...scoped(number, "ViewCode"),
      repository,
      ...(upstream ? { upstream } : {}),
    });
    const rows = [
      fork(16655, "pingdotgg/t3code", true),
      fork(70, "CreatorGhost/ViewCode"),
      fork(22541, "pingdotgg/t3code", true),
    ];
    const items = groupPullRequestListByProject(rows, labelOf, new Set(["mac:ViewCode:upstream"]));
    expect(
      items.map((item) =>
        item.kind === "project"
          ? `${item.collapsed ? "+" : "-"}${item.label} · ${item.repositoryLabel} ${item.count}`
          : `#${item.entry.number}`,
      ),
    ).toEqual([
      "-ViewCode · CreatorGhost/ViewCode 1",
      "#70",
      "+ViewCode · pingdotgg/t3code (upstream) 2",
    ]);
    // Only upstream rows still need a header to say so.
    expect(
      shape(groupPullRequestListByProject([rows[0]!, rows[2]!], labelOf, new Set())).slice(0, 1),
    ).toEqual(["-ViewCode 2"]);
  });

  it("draws no header for a single project", () => {
    const rows = [scoped(2, "sutra"), scoped(1, "sutra")];
    expect(shape(groupPullRequestListByProject(rows, labelOf, new Set(["mac:sutra"])))).toEqual([
      "#2",
      "#1",
    ]);
  });
});

// Guards dc779d7450 and 85c82be5ab: "By you" and author:me judge a row by the account its
// repository was read as (a work account that alone can see it), not gh's active account.
describe("the account a pull request list reads as", () => {
  const cups = EnvironmentId.make("cups");
  const authored = (login: string, patch: Partial<PullRequestListEntry> = {}) =>
    entry(5, { state: "open", author: { login, name: null, avatarUrl: null }, ...patch });
  const page = (
    entries: readonly PullRequestListEntry[],
    patch: Partial<PullRequestListResult> = {},
  ): PullRequestListResult => ({
    entries,
    nextCursors: {},
    truncated: false,
    viewers: { "github.com": "octocat" },
    providers: [],
    errors: [],
    ...patch,
  });

  it("counts a project's pull requests as yours when its own account opened them", () => {
    const work = authored("work-user", { projectId: "work" as PullRequestListEntry["projectId"] });
    const merged = mergeEnvironmentPullRequestPages([
      {
        environmentId: cups,
        pages: pullRequestListHead(null, {
          ...page([work, authored("someone", { number: 1 })]),
          viewers: { "github.com": "personal-user" },
          accounts: { ["work" as PullRequestListEntry["projectId"]]: "work-user" },
        }),
      },
    ]);
    const rows = filterPullRequestList(
      merged.entries,
      { ...DEFAULT_PR_LIST_CONTROLS, involvement: "authored" },
      merged.viewers,
      "",
      merged.localSearchHosts,
    );
    expect(rows.map((row) => row.number)).toEqual([5]);
  });

  it("keeps a row's own viewer when the host's active account is personal", () => {
    const work = authored("work-user", { viewerLogin: "work-user" });
    const viewers = { "github.com": "personal-user" };
    for (const controls of [
      { ...DEFAULT_PR_LIST_CONTROLS, involvement: "authored" as const },
      { ...DEFAULT_PR_LIST_CONTROLS, filters: { author: "me" } },
    ]) {
      expect(
        filterPullRequestList([work], controls, viewers, "", new Set()).map((row) => row.number),
      ).toEqual([5]);
    }
    expect(
      pullRequestListRowsAreEqual(
        { ...work, environmentId: cups },
        { ...work, environmentId: cups, viewerLogin: "personal-user" },
      ),
    ).toBe(false);
  });
});
