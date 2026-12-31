import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { selectThreadDiffPanelSelection, useDiffPanelStore } from "./diffPanelStore";

// ViewCode: a running turn has no turn diff yet, so a changed file opens the working tree diff.
it("opens working tree changes at a file, re-revealing it on repeat", () => {
  const threadRef = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("thread") };
  const store = useDiffPanelStore.getState();
  store.selectWorkingTreeFile(threadRef, "src/app.ts");
  store.selectWorkingTreeFile(threadRef, "src/app.ts");

  expect(selectThreadDiffPanelSelection(useDiffPanelStore.getState(), threadRef)).toEqual({
    kind: "unstaged",
    filePath: "src/app.ts",
    revealRequestId: 2,
  });
});
