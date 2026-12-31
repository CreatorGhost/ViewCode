import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { spawnedGroupSummary } from "../components/chat/SpawnedAgentRows";
import { sidebarProjectGroupsSelector } from "../components/sidebar/useSidebarProjectGroups";
import { makeThreadFixture } from "../test-fixtures";
import {
  activeSidechatSelector,
  childAgentsSelector,
  heldSelector,
  otherRunningAgentsSelector,
  threadTabShellsSelector,
} from "./viewcodeShellSelections";
import { presentViewCodeThreadShells } from "./viewcodeThreadShells";

const base = makeThreadFixture();
const environmentId = base.environmentId;
const at = (second: number) => DateTime.makeUnsafe(new Date(Date.UTC(2030, 0, 1, 0, 0, second)));
const running = {
  status: "running" as const,
  activeRunId: RunId.make("run"),
  latestRunId: RunId.make("run"),
};

function shell(id: string, source: Partial<OrchestrationV2ThreadShell> = {}) {
  return presentThreadShell(environmentId, {
    ...base.source,
    id: ThreadId.make(id),
    title: id,
    ...source,
  } as OrchestrationV2ThreadShell);
}
const childOf = (parent: string) => ({ parentThreadId: ThreadId.make(parent) });
const present = presentViewCodeThreadShells;
const key = (id: string) => scopedThreadKey({ environmentId, threadId: ThreadId.make(id) });

/** Runs `select` over each list as a subscribed reader would and counts the values it was given. */
function renders<Source, Value>(select: (source: Source) => Value, lists: ReadonlyArray<Source>) {
  const seen = new Set<Value>();
  for (const list of lists) seen.add(select(list));
  return seen.size;
}

describe("shell selections", () => {
  const lead = shell("lead");
  const child = shell("child", childOf("lead"));
  const other = shell("other");
  // Another thread streaming: twenty updates that touch nothing these readers show.
  const unrelated = Array.from({ length: 20 }, (_, tick) =>
    present([lead, child, shell("other", { updatedAt: at(tick + 1), itemCount: tick + 1 })]),
  );

  it("holds a lead's agents through another thread's updates and follows the agent's own", () => {
    const select = childAgentsSelector(environmentId, ThreadId.make("lead"));
    const before = select(present([lead, child, other]));
    expect(before.map((agent) => agent.thread.id)).toEqual(["child"]);
    expect(renders(select, unrelated)).toBe(1);
    expect(select(unrelated[0]!)).toBe(before);

    const started = select(
      present([lead, shell("child", { ...childOf("lead"), ...running }), other]),
    );
    expect(started).not.toBe(before);
    expect(started[0]?.running).toBe(true);
    // The lead's own record of a provider-native agent counts too.
    const recorded = select(
      present([
        shell("lead", { runningSubagentThreadIds: [ThreadId.make("child")] }),
        child,
        other,
      ]),
    );
    expect(recorded[0]?.running).toBe(true);
    expect(
      select(present([lead, shell("child", { ...childOf("lead"), title: "Renamed" })]))[0]?.thread
        .title,
    ).toBe("Renamed");
  });

  it("holds the Stop button's other running agents and follows a start, a stop and a rename", () => {
    const select = otherRunningAgentsSelector({ environmentId, threadId: ThreadId.make("lead") });
    const runningChild = shell("child", { ...childOf("lead"), ...running });
    const before = select(present([lead, runningChild, other]));
    expect(before).toEqual([{ id: "child", title: "child" }]);
    expect(
      renders(
        select,
        Array.from({ length: 20 }, (_, tick) =>
          present([
            lead,
            // The running agent's own streaming ticks do not change the choice either.
            shell("child", { ...childOf("lead"), ...running, updatedAt: at(tick + 1) }),
            shell("other", { updatedAt: at(tick + 1) }),
          ]),
        ),
      ),
    ).toBe(1);
    expect(select(present([lead, child, other]))).toEqual([]);
    expect(
      select(present([lead, shell("child", { ...childOf("lead"), ...running, title: "Renamed" })])),
    ).toEqual([{ id: "child", title: "Renamed" }]);
  });

  it("holds the dock's side chat and follows a newer one, a rename and the user's pick", () => {
    const side = (id: string, second: number, title = id) =>
      shell(id, { ...childOf("lead"), kind: "sidechat", updatedAt: at(second), title });
    const select = activeSidechatSelector(environmentId, ThreadId.make("lead"), null);
    const before = select(present([lead, side("a", 1), side("b", 2), other]));
    expect(before).toEqual({ id: "b", title: "b" });
    expect(
      renders(
        select,
        Array.from({ length: 20 }, (_, tick) =>
          // The shown side chat streams and another thread updates: same side chat.
          present([
            lead,
            side("a", 1),
            side("b", tick + 2),
            shell("other", { updatedAt: at(tick) }),
          ]),
        ),
      ),
    ).toBe(1);
    expect(select(present([lead, side("a", 9), side("b", 2)]))).toEqual({ id: "a", title: "a" });
    expect(select(present([lead, side("a", 1), side("b", 2, "Renamed")]))?.title).toBe("Renamed");
    const picked = activeSidechatSelector(environmentId, ThreadId.make("lead"), ThreadId.make("a"));
    expect(picked(present([lead, side("a", 1), side("b", 2)]))?.id).toBe("a");
  });

  it("holds the tab strip through threads that are not tabs and follows a tab or its lead", () => {
    const select = threadTabShellsSelector([key("lead"), key("child")], key("child"));
    const before = select(present([lead, child, other]));
    expect([...before.byKey.keys()]).toEqual([key("lead"), key("child")]);
    expect(before.leadTitleByKey.get(key("child"))).toBe("lead");
    expect(renders(select, unrelated)).toBe(1);

    const done = select(
      present([lead, shell("child", { ...childOf("lead"), status: "completed" }), other]),
    );
    expect(done).not.toBe(before);
    expect(
      select(present([shell("lead", { title: "Renamed" }), child])).leadTitleByKey.get(
        key("child"),
      ),
    ).toBe("Renamed");
    // The active thread shows even before it is in the tab list.
    expect(
      threadTabShellsSelector(undefined, key("other"))(present([other])).byKey.has(key("other")),
    ).toBe(true);
  });

  it("holds a spawned group's summary until one of its agents changes state", () => {
    const spawns = [{ toThreadId: ThreadId.make("child"), delivery: "started" as const }];
    const select = heldSelector(
      (threads: Parameters<typeof spawnedGroupSummary>[0]) =>
        spawnedGroupSummary(threads, spawns, environmentId),
      Object.is,
    );
    expect(renders(select, unrelated)).toBe(1);
    expect(select(present([lead, shell("child", { ...childOf("lead"), ...running })]))).toBe(
      "1 running",
    );
  });

  it("holds the folder order until an update moves a folder", () => {
    const projectA = base.projectId;
    const projectB = "project-b" as typeof projectA;
    const group = (projectId: typeof projectA, title: string) =>
      ({
        projectKey: title,
        title,
        memberProjectRefs: [{ environmentId, projectId }],
      }) as never;
    const groups = [group(projectA, "A"), group(projectB, "B")];
    const select = sidebarProjectGroupsSelector(groups, "updated_at");
    const inA = (second: number) => shell("a", { projectId: projectA, updatedAt: at(second) });
    const inB = (second: number) => shell("b", { projectId: projectB, updatedAt: at(second) });
    const before = select([inA(50), inB(1)]);
    expect(before.map((entry) => (entry as { title: string }).title)).toEqual(["A", "B"]);
    // The leading folder's thread streams: every update is newer, the order is the same.
    expect(
      renders(
        select,
        Array.from({ length: 20 }, (_, tick) => [inA(51 + tick), inB(1)]),
      ),
    ).toBe(1);
    expect(select([inA(50), inB(59)]).map((entry) => (entry as { title: string }).title)).toEqual([
      "B",
      "A",
    ]);
  });
});
