import { useAtomValue } from "@effect/atom-react";
import { arrayElementsEqual } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useClientSettings } from "../../hooks/useSettings";
import {
  getProjectOrderKey,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import {
  buildSidebarProjectSnapshots,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useProjects } from "../../state/entities";
import { environmentThreadShells } from "../../state/threads";
import { heldSelector } from "../../state/viewcodeShellSelections";
import { legacyProjectCwdPreferenceKey, useUiStateStore } from "../../uiStateStore";
import { orderItemsByPreferredIds, sortLogicalProjectsForSidebar } from "../Sidebar.logic";
import { isRockBot } from "@t3tools/client-runtime/state/rockbot";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

const NO_ENVIRONMENTS: ReadonlySet<EnvironmentId> = new Set();

/**
 * The sidebar's project folders with their names and members, not yet in sidebar order. For
 * readers that only need a folder's name or members: the order follows thread activity, and
 * subscribing to it would re-render them on every thread update.
 */
export function useSidebarProjectSnapshots(
  excludedEnvironmentIds: ReadonlySet<EnvironmentId> = NO_ENVIRONMENTS,
): ReadonlyArray<SidebarProjectSnapshot> {
  const allProjects = useProjects();
  const projects =
    excludedEnvironmentIds.size === 0
      ? allProjects
      : allProjects.filter((project) => !excludedEnvironmentIds.has(project.environmentId));
  const projectOrder = useUiStateStore((store) => store.projectOrder);
  const sortOrder = useClientSettings((settings) => settings.sidebarProjectSortOrder);
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  return (() => {
    const labelById = new Map(
      environments.map((environment) => [environment.environmentId, environment.label] as const),
    );
    return buildSidebarProjectSnapshots({
      projects:
        sortOrder === "manual"
          ? orderItemsByPreferredIds({
              items: projects,
              preferredIds: projectOrder,
              getId: getProjectOrderKey,
              getPreferenceIds: (project) => [
                getProjectOrderKey(project),
                legacyProjectCwdPreferenceKey(project.workspaceRoot),
              ],
            })
          : projects,
      settings: groupingSettings,
      primaryEnvironmentId,
      resolveEnvironmentLabel: (environmentId) => labelById.get(environmentId) ?? null,
    });
  })();
}

/** Exported for tests. */
export function sidebarProjectGroupsSelector(
  unsortedGroups: ReadonlyArray<SidebarProjectSnapshot>,
  sortOrder: Parameters<typeof sortLogicalProjectsForSidebar>[2],
) {
  return heldSelector(
    (threads: ReadonlyArray<EnvironmentThreadShell>): ReadonlyArray<SidebarProjectSnapshot> =>
      sortLogicalProjectsForSidebar(
        unsortedGroups,
        // RockBot chats live in No project only as storage; chatting with RockBot must not
        // move that folder up.
        threads.filter((thread) => !isRockBot(thread.source)),
        sortOrder,
      ),
    arrayElementsEqual,
  );
}

/**
 * The sidebar's project folders, grouped across environments and in sidebar order. The app
 * rail's project switcher reads the same list so both offer the same projects in the same order.
 */
export function useSidebarProjectGroups(
  excludedEnvironmentIds?: ReadonlySet<EnvironmentId>,
): ReadonlyArray<SidebarProjectSnapshot> {
  const unsortedGroups = useSidebarProjectSnapshots(excludedEnvironmentIds);
  const sortOrder = useClientSettings((settings) => settings.sidebarProjectSortOrder);
  // The order follows thread activity, but most thread updates leave it as it is: readers
  // re-render when a folder moves, not on every update.
  const select = sidebarProjectGroupsSelector(unsortedGroups, sortOrder);
  return useAtomValue(environmentThreadShells.threadShellsAtom, select);
}
