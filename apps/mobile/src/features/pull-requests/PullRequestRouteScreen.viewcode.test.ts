// @effect-diagnostics nodeBuiltinImport:off - a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const screen = NodeFS.readFileSync(
  NodePath.join(import.meta.dirname, "PullRequestRouteScreen.tsx"),
  "utf8",
);

// The pull request screen is upstream's, so a merge can bring these back without a conflict or
// a type error; this checks ViewCode's wiring on it.
describe("ViewCode pull request screen", () => {
  // 9156118f9c (#51): a focus refresh restarted a detail load already in flight, and the
  // cancelled load showed as an error. The query atoms revalidate on their own.
  it("does not refresh the pull request on focus", () => {
    expect(screen).not.toContain("useFocusEffect");
  });

  // 95ce86e913 (#48): pull requests open from Settings, not a tab, and the split-view sidebar lists
  // chats. Back keeps PR history, a cold link lands on the list, and the pane always has Back.
  it("goes back through PR history to the list, also in split view", () => {
    expect(screen).toContain('useDetailBack("PullRequests")');
    expect(screen).toContain("onBack={returnToList}");
    expect(screen).not.toContain("useAndroidWorkspaceBack");
  });
});
