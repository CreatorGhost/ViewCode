import { EnvironmentId, MessageId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { originNamedAtTimelineStart, resolveThreadOrigin } from "./threadOrigin.ts";

// ViewCode guard: "Fork from here" on a user message copies the history instead of leaving a
// fork row, so the fork showed no "forked from" notice and no way back to its source.
it("names a message fork's source at the top of its timeline", () => {
  const source = ThreadId.make("source");
  const lineage = {
    rootThreadId: source,
    parentThreadId: source,
    relationshipToParent: "fork" as const,
  };
  const environmentId = EnvironmentId.make("environment-1");
  const messageFork = {
    lineage,
    forkedFrom: null,
    viewcodeMessageFork: {
      sourceThreadId: source,
      messageId: MessageId.make("message"),
      turnItemId: TurnItemId.make("item"),
    },
  };
  const origin = resolveThreadOrigin(messageFork, environmentId);
  if (origin?.kind !== "fork") throw new Error("expected a fork origin");
  expect(origin.ref).toEqual({ environmentId, threadId: source });
  expect(originNamedAtTimelineStart(origin, messageFork)).toBe(true);
  // A run fork has its own row, and a launch its first message.
  expect(originNamedAtTimelineStart(origin, {})).toBe(false);
  expect(originNamedAtTimelineStart({ ...origin, kind: "launched" }, messageFork)).toBe(false);
  expect(originNamedAtTimelineStart({ ...origin, kind: "subagent" }, {})).toBe(true);
});
