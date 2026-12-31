import { expect, it } from "vite-plus/test";

import {
  resolveCurrentWorkspaceLabel,
  resolveEnvModeLabel,
  resolveLockedWorkspaceLabel,
  shouldOpenWorkspaceMore,
} from "./BranchToolbar.logic";
import { resolveRuntimeModeOptions, runtimeModeOptions } from "./chat/runtimeModeConfig";

it("names the workspace choice by what happens to the person's files", () => {
  expect(resolveEnvModeLabel("local")).toBe("In my folder");
  expect(resolveEnvModeLabel("worktree")).toBe("In a separate copy");
  expect(resolveCurrentWorkspaceLabel("/repo/.worktrees/a")).toBe("In this copy");
  expect(resolveLockedWorkspaceLabel(null, "local")).toBe("In my folder");
});

it("opens More only when the branch in play is not the default", () => {
  const onDefault = { isDefaultRef: true, refName: "main" };
  const more = (
    envMode: "local" | "worktree",
    status: typeof onDefault | null,
    draft: string | null,
  ) => shouldOpenWorkspaceMore({ envMode, status, draftBranch: draft });
  expect(more("local", onDefault, "main")).toBe(false);
  expect(more("worktree", onDefault, null)).toBe(false);
  expect(more("worktree", onDefault, "main")).toBe(false);
  expect(more("worktree", onDefault, "release")).toBe(true);
  expect(more("local", { isDefaultRef: false, refName: "feature" }, "feature")).toBe(true);
  expect(more("local", null, "feature")).toBe(false);
});

it("names the permission modes in plain words", () => {
  expect(
    resolveRuntimeModeOptions(runtimeModeOptions, undefined).map((option) => option.label),
  ).toEqual(["Ask me first", "Edit freely", "Ask when unsure", "Never ask"]);
});
