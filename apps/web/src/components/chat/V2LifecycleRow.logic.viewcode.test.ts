import { expect, it } from "vite-plus/test";

import { handoffDetailRetriesOnOpen } from "./V2LifecycleRow.logic";

// ViewCode: the handoff popup tells the user to close and reopen it after a failed load.
it("loads a handoff's context again when the popup reopens after a failed load", () => {
  expect(handoffDetailRetriesOnOpen(true, "Request timed out")).toBe(true);
  // The first open starts the load itself, and a loaded popup keeps what it has.
  expect(handoffDetailRetriesOnOpen(false, null)).toBe(false);
  expect(handoffDetailRetriesOnOpen(true, null)).toBe(false);
});
