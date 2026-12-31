import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Atom from "effect/reactivity/Atom";
import { Profiler } from "react";
import { expect, it } from "vite-plus/test";

import { act, render } from "../../test/render";
import { AppAtomRegistryProvider, appAtomRegistry } from "../rpc/atomRegistry";
import { makeThreadFixture } from "../test-fixtures";

import {
  useActiveSidechat,
  useChildAgents,
  useOtherRunningAgents,
  useThreadTabShells,
} from "./viewcodeShellSelections";
import { presentViewCodeThreadShells, type ViewCodeSidebarThread } from "./viewcodeThreadShells";

const base = makeThreadFixture();
const environmentId = base.environmentId;
const leadId = ThreadId.make("lead");
const shell = (id: string, source: Partial<OrchestrationV2ThreadShell> = {}) =>
  presentThreadShell(environmentId, {
    ...base.source,
    id: ThreadId.make(id),
    title: id,
    ...source,
  } as OrchestrationV2ThreadShell);
const key = (id: string) => scopedThreadKey({ environmentId, threadId: ThreadId.make(id) });
const TABS = [key("lead"), key("child")];
const LEAD_REF = { environmentId, threadId: leadId };

const list = Atom.keepAlive(Atom.make<ReadonlyArray<ViewCodeSidebarThread>>([]));
// A Profiler reports each commit of the reader under it.
const renders = { agents: 0, stop: 0, sidechat: 0, tabs: 0 };
const count = (id: string) => {
  renders[id as keyof typeof renders] += 1;
};
function Agents() {
  return <p data-testid="agents">{useChildAgents(environmentId, leadId, list).length}</p>;
}
function Stop() {
  return <p>{useOtherRunningAgents(LEAD_REF, list).length}</p>;
}
function Sidechat() {
  return <p>{useActiveSidechat(environmentId, leadId, null, list)?.title}</p>;
}
function Tabs() {
  return (
    <p data-testid="tabs">
      {useThreadTabShells(TABS, key("lead"), list).byKey.get(key("child"))?.title}
    </p>
  );
}

it("re-renders shell readers for their own threads, not for every shell update", async () => {
  const lead = shell("lead");
  const child = shell("child", { parentThreadId: leadId });
  const set = (other: number, childTitle?: string) =>
    act(() =>
      appAtomRegistry.set(
        list,
        presentViewCodeThreadShells([
          lead,
          childTitle === undefined
            ? child
            : shell("child", { parentThreadId: leadId, title: childTitle }),
          shell("other", {
            updatedAt: DateTime.makeUnsafe(new Date(Date.UTC(2030, 0, 1, 0, 0, other))),
            itemCount: other,
          }),
        ]),
      ),
    );
  await set(0);
  const screen = await render(
    <AppAtomRegistryProvider>
      <Profiler id="agents" onRender={count}>
        <Agents />
      </Profiler>
      <Profiler id="stop" onRender={count}>
        <Stop />
      </Profiler>
      <Profiler id="sidechat" onRender={count}>
        <Sidechat />
      </Profiler>
      <Profiler id="tabs" onRender={count}>
        <Tabs />
      </Profiler>
    </AppAtomRegistryProvider>,
    { router: false },
  );
  await expect.element(screen.getByTestId("agents")).toHaveTextContent("1");
  const mounted = { ...renders };

  for (let tick = 1; tick <= 20; tick += 1) await set(tick);
  expect(renders).toEqual(mounted);

  await set(21, "Renamed");
  await expect.element(screen.getByTestId("tabs")).toHaveTextContent("Renamed");
  expect(renders.agents).toBe(mounted.agents + 1);
  expect(renders.tabs).toBe(mounted.tabs + 1);
  // Neither shows the idle agent's title.
  expect(renders.stop).toBe(mounted.stop);
  expect(renders.sidechat).toBe(mounted.sidechat);
});
