import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ShellSnapshot,
  OrchestrationV2ThreadFamily,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vite-plus/test";

import { PrimaryConnectionTarget } from "./connection/model.ts";
import type { EnvironmentConnectionPhase } from "./connection/presentation.ts";
import { v2ShellSnapshot, v2ThreadShell } from "./state/orchestrationV2TestFixtures.ts";
import type { EnvironmentShellState } from "./state/shell.ts";
import { createViewCodeThreadShellAtoms } from "./viewcodeThreadAtoms.ts";

const here = EnvironmentId.make("environment-here");
const there = EnvironmentId.make("environment-there");
const shell = (id: string, fields: Partial<OrchestrationV2ThreadShell> = {}) => ({
  ...v2ThreadShell,
  id: ThreadId.make(id),
  ...fields,
});
const agentOf = (parent: string) => ({
  lineage: {
    ...v2ThreadShell.lineage,
    parentThreadId: ThreadId.make(parent),
    relationshipToParent: "subagent" as const,
  },
});
const movedTo = (threadId: string) => ({
  handoff: {
    state: "departed" as const,
    handoffId: "handoff-1",
    environmentId: there,
    label: "There",
    threadId: ThreadId.make(threadId),
  },
});

/** Ids of every shell and of the listed ones; `here` hides the tag "private". */
function listThreads(snapshots: Record<string, ReadonlyArray<OrchestrationV2ThreadShell>>) {
  const threads = createViewCodeThreadShellAtoms({
    catalogValueAtom: Atom.make({
      isReady: true,
      entries: new Map(
        Object.keys(snapshots)
          .map((id) => EnvironmentId.make(id))
          .map((environmentId) => [
            environmentId,
            {
              target: new PrimaryConnectionTarget({
                environmentId,
                label: "Environment",
                httpBaseUrl: "https://example.test",
                wsBaseUrl: "wss://example.test",
              }),
              profile: Option.none(),
              enabled: true,
            },
          ]),
      ),
    }),
    snapshotAtom: Atom.family((environmentId: EnvironmentId) =>
      Atom.make<OrchestrationV2ShellSnapshot | null>({
        ...v2ShellSnapshot,
        threads: snapshots[environmentId] ?? [],
      }),
    ),
    connectionPhaseAtom: Atom.family((_: EnvironmentId) =>
      Atom.make<EnvironmentConnectionPhase>("connected"),
    ),
    shellStateAtom: Atom.family((_: EnvironmentId) =>
      Atom.make<Pick<EnvironmentShellState, "status" | "removedAt">>({
        status: "live",
        removedAt: new Map(),
      }),
    ),
    threadFamilyAtom: () =>
      Atom.make<AsyncResult.AsyncResult<OrchestrationV2ThreadFamily, unknown>>(
        AsyncResult.initial(),
      ),
    hiddenThreadTagsAtom: Atom.family((environmentId: EnvironmentId) =>
      Atom.make<ReadonlyArray<string> | null>(environmentId === here ? ["private"] : null),
    ),
    threadGroupsEnabledAtom: Atom.family((_: EnvironmentId) => Atom.make(true)),
  });
  const registry = AtomRegistry.make();
  const ids = (atom: Atom.Atom<ReadonlyArray<{ readonly id: string }>>) =>
    registry.get(atom).map((thread) => thread.id);
  return {
    all: ids(threads.threadShellsAtom),
    listed: ids(threads.listedThreadShellsAtom),
    upstreamVisible: ids(threads.visibleThreadShellsAtom),
  };
}

// ViewCode's Home read every shell, so a moved chat was listed on both computers and a hidden
// tag hid nothing there. Its list keeps agents, which navigation's rows leave out.
it("lists what navigation lists, with agents kept for the lead's tree", () => {
  const { all, listed } = listThreads({
    [here]: [
      shell("lead"),
      shell("agent", agentOf("lead")),
      shell("left-behind", movedTo("continues")),
      shell("secret", { tags: ["private"] }),
      shell("secret-agent", agentOf("secret")),
    ],
    [there]: [shell("continues")],
  });
  expect(all).toEqual(["lead", "agent", "left-behind", "secret", "secret-agent", "continues"]);
  expect(listed).toEqual(["lead", "agent", "continues"]);
});

// A moved chat's agents stay on the computer it left. With the copy dropped each of them listed
// as a chat of its own, on web and on the phone.
it("drops a moved chat's finished agents with the copy it left behind", () => {
  const { listed } = listThreads({
    [here]: [
      shell("left-behind", movedTo("continues")),
      shell("done", agentOf("left-behind")),
      shell("done-sub", agentOf("done")),
      shell("asking", {
        ...agentOf("left-behind"),
        pendingRuntimeRequest: {
          id: RuntimeRequestId.make("request-asking"),
          kind: "permission",
          createdAt: v2ThreadShell.updatedAt,
        },
      }),
      shell("other"),
    ],
    [there]: [shell("continues")],
  });
  expect(listed).toEqual(["asking", "other", "continues"]);
});

it("keeps the copy and its agents while the computer it moved to is not listed", () => {
  const { listed } = listThreads({
    [here]: [shell("left-behind", movedTo("continues")), shell("done", agentOf("left-behind"))],
  });
  expect(listed).toEqual(["left-behind", "done"]);
});

// Upstream hides every child whose parent is not loaded while a tag is hidden: its rows never
// show children. ViewCode's lists do, so an untagged task delegated from a computer that is not
// connected, and an agent still at work under an archived lead, vanished.
it("lists an untagged child whose lead is not loaded while a tag is hidden", () => {
  const away = EnvironmentId.make("environment-away");
  const { listed, upstreamVisible } = listThreads({
    [here]: [
      shell("secret", { tags: ["private"] }),
      shell("delegated", {
        delegatedFrom: { environmentId: away, threadId: ThreadId.make("x"), title: "Lead" },
      }),
      shell("orphan-agent", agentOf("archived-lead")),
      shell("orphan-sub", agentOf("orphan-agent")),
      shell("tagged-orphan", { ...agentOf("archived-lead"), tags: ["private"] }),
      shell("tagged-orphan-sub", agentOf("tagged-orphan")),
    ],
  });
  expect(upstreamVisible).toEqual([]);
  expect(listed).toEqual(["delegated", "orphan-agent", "orphan-sub"]);
});
