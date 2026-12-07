// @effect-diagnostics nodeBuiltinImport:off - a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// ViewCode keeps its own stack (95ce86e913, #48): the PR list is the PullRequests route, opened
// from Settings, and upstream's workspace tabs and detail router stay dormant. Upstream's list
// reads both, which compiles (`useWorkspaceTabControls()!`) yet crashes on open, and its row taps
// dispatch an action no ViewCode router handles. A merge can bring either back without a conflict.
describe("ViewCode pull request list", () => {
  it("keeps search and position in the PullRequests route's context", () => {
    const screen = read("PullRequestsScreen.tsx");
    expect(screen).toContain("usePullRequestListContext()");
    expect(screen).not.toContain("WorkspaceTabsContext");
  });

  it("pushes a pull request and its reviewers over the list", () => {
    const screen = read("PullRequestsScreen.tsx");
    const actions = read("usePullRequestListActions.ts");
    expect(screen).toContain('StackActions.push("PullRequest", params)');
    expect(actions).toContain('StackActions.push("PullRequest", params(entry))');
    expect(actions).toContain('navigation.navigate("PullRequestReviewers", params(entry))');
    for (const source of [screen, actions]) {
      expect(source).not.toContain("useSelectWorkspaceDetail");
      expect(source).not.toContain("useOpenWorkspaceDetail");
    }
  });
});
