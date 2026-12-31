import { RunId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { v2Now, v2ThreadShell } from "./orchestrationV2TestFixtures.ts";
import { childThreadInputsTitle, pendingSubagentRequestsByThread } from "./threadShell.ts";

// ViewCode guard: the dock marks its side chats with `kind`, not upstream's `lineage.sideChat`.
// With the dock closed, an approval waiting in one marked nothing the user could see.
describe("a dock side chat's request (ViewCode)", () => {
  const root = v2ThreadShell;
  const sideChat = {
    ...root,
    id: ThreadId.make("dock-side-chat"),
    kind: "sidechat" as const,
    status: "running" as const,
    activityRunStatus: "running" as const,
    latestRunId: RunId.make("dock-side-chat-run"),
    lineage: { ...root.lineage, parentThreadId: root.id, relationshipToParent: "fork" as const },
    pendingRuntimeRequest: {
      id: RuntimeRequestId.make("ask"),
      kind: "command" as const,
      createdAt: v2Now,
    },
  };

  it("marks its parent, as a /side chat's does", () => {
    expect([...pendingSubagentRequestsByThread([root, sideChat])]).toEqual([[root.id, "approval"]]);
  });

  it("is named a side chat where the parent lists it", () => {
    expect(
      childThreadInputsTitle([
        { hasPendingApprovals: true, lineage: sideChat.lineage, source: sideChat },
      ]),
    ).toBe("Side chat needs approval");
  });
});
