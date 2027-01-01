import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { railProjectMachine } from "./appRail.logic";

const here = EnvironmentId.make("here");
const there = EnvironmentId.make("there");
const member = (environmentId: EnvironmentId, environmentLabel: string | null) =>
  ({ environmentId, environmentLabel }) as SidebarProjectGroupMember;

// ViewCode guard: folders from another computer sit among this one's on the rail, so each
// must say where it lives.
it("names the other machine a rail folder lives on (ViewCode)", () => {
  const machine = (...memberProjects: SidebarProjectGroupMember[]) =>
    railProjectMachine({ memberProjects }, here);

  expect(machine(member(here, "M4"))).toBeNull();
  expect(machine(member(there, "M6"))).toEqual({ environmentId: there, description: "On M6" });
  expect(machine(member(here, "M4"), member(there, "M6"))).toEqual({
    environmentId: there,
    description: "Also on M6",
  });
  // Two checkouts on one machine name it once.
  expect(machine(member(there, "M6"), member(there, "M6"))?.description).toBe("On M6");
  expect(machine(member(there, null))?.description).toBe("On another computer");
});
