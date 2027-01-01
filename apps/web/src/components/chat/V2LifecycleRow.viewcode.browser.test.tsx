import { EnvironmentId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";

import "~/index.css";
import { render } from "../../../test/render";
import { SideThreadsOpenContext } from "../../hooks/useSideThreadTrigger";
import { V2LifecycleRow } from "./V2LifecycleRow";

const at = DateTime.makeUnsafe("2026-03-17T19:12:28.000Z");
const base = {
  threadId: ThreadId.make("thread"),
  runId: RunId.make("run-1"),
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 0,
  status: "completed" as const,
  title: null,
  startedAt: at,
  completedAt: at,
  updatedAt: at,
};
const items = [
  {
    ...base,
    id: TurnItemId.make("fork"),
    type: "fork",
    source: { type: "run", threadId: ThreadId.make("source"), runId: RunId.make("run-0") },
    targetThreadId: ThreadId.make("thread"),
  },
  {
    ...base,
    id: TurnItemId.make("created"),
    type: "thread_created",
    targetThreadId: ThreadId.make("made"),
    title: "Made chat",
  },
] as unknown as OrchestrationV2TurnItem[];

const rows = (canOpen: boolean, onOpenThread: () => void, resourceSummary = false) => (
  <SideThreadsOpenContext value={canOpen}>
    {items.map((item) => (
      <V2LifecycleRow
        key={item.id}
        item={item}
        environmentId={EnvironmentId.make("environment")}
        resourceSummary={resourceSummary}
        runs={[]}
        onOpenThread={onOpenThread}
      />
    ))}
  </SideThreadsOpenContext>
);

// The guest page and linked-thread pane pass a handler that does nothing, so a button there is dead.
it("draws no Open buttons where threads cannot be opened", async () => {
  const onOpenThread = vi.fn();
  await using screen = await render(rows(true, onOpenThread), { router: false });
  expect(document.querySelectorAll("button")).toHaveLength(2);
  await screen.rerender(rows(true, onOpenThread, true));
  expect(document.querySelectorAll("button")).toHaveLength(2);

  for (const summary of [false, true]) {
    await screen.rerender(rows(false, onOpenThread, summary));
    expect(document.querySelectorAll("button")).toHaveLength(0);
    expect(document.body.textContent).toContain("Forked from conversation");
    expect(document.body.textContent).toContain("Made chat");
  }
});
