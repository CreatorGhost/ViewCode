import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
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

// ViewCode's Home read every shell, so a moved chat was listed on both computers and a hidden
// tag hid nothing there. Its list keeps agents, which navigation's rows leave out.
it("lists what navigation lists, with agents kept for the lead's tree", () => {
  const here = EnvironmentId.make("environment-here");
  const there = EnvironmentId.make("environment-there");
  const shell = (id: string, fields: Partial<OrchestrationV2ThreadShell> = {}) => ({
    ...v2ThreadShell,
    id: ThreadId.make(id),
    ...fields,
  });
  const snapshots: Record<string, ReadonlyArray<OrchestrationV2ThreadShell>> = {
    [here]: [
      shell("lead"),
      shell("agent", {
        lineage: {
          ...v2ThreadShell.lineage,
          parentThreadId: ThreadId.make("lead"),
          relationshipToParent: "subagent",
        },
      }),
      shell("left-behind", {
        handoff: {
          state: "departed",
          handoffId: "handoff-1",
          environmentId: there,
          label: "There",
          threadId: ThreadId.make("continues"),
        },
      }),
      shell("secret", { tags: ["private"] }),
    ],
    [there]: [shell("continues")],
  };
  const threads = createViewCodeThreadShellAtoms({
    catalogValueAtom: Atom.make({
      isReady: true,
      entries: new Map(
        [here, there].map((environmentId) => [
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
  expect(ids(threads.threadShellsAtom)).toEqual([
    "lead",
    "agent",
    "left-behind",
    "secret",
    "continues",
  ]);
  expect(ids(threads.listedThreadShellsAtom)).toEqual(["lead", "agent", "continues"]);
});
