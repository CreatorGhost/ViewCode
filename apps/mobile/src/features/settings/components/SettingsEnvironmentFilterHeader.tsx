import { useGT, plural, part } from "gt-react-native";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { useNavigation } from "@react-navigation/native";
import { Platform, Pressable } from "react-native";

import { ControlPillMenu } from "../../../components/ControlPill";
import { SymbolView } from "../../../components/AppSymbol";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { withNativeGlassHeaderItem } from "../../layout/native-glass-header-items";
import { useAdaptiveWorkspaceLayout } from "../../layout/AdaptiveWorkspaceLayout";
import type { AppBarMenu } from "../../../components/ui/AppBar.types";
import { ENVIRONMENT_MACHINE_SYMBOLS } from "../../../components/EnvironmentMachineSymbol";
import { useSettingsEnvironmentFilter } from "../settings-environment-filter";

export function SettingsEnvironmentFilterHeader(props: { readonly closeSettings?: boolean }) {
  const navigation = useNavigation();
  const { layout } = useAdaptiveWorkspaceLayout();
  const closeSettings = props.closeSettings === true && !layout.usesSplitView;
  const {
    availableTargets,
    selectedTargets,
    selectedIds,
    selectAll,
    toggleEnvironment,
    selectableProjectGroups,
    selectedProjectKey,
    selectProject,
  } = useSettingsEnvironmentFilter();
  if (Platform.OS !== "ios") return null;

  const filterIcon =
    selectedIds === null && selectedProjectKey === null
      ? "line.3.horizontal.decrease"
      : "line.3.horizontal.decrease.circle.fill";
  const filterVersion = JSON.stringify({
    closeSettings,
    selection: selectedIds === null ? null : [...selectedIds].sort(),
    targets: availableTargets.map((entry) => [entry.environmentId, entry.label, entry.displayUrl]),
    project: selectedProjectKey,
    projects: selectableProjectGroups.map((group) => [group.key, group.label]),
  });

  return (
    <NativeStackScreenOptions
      optionsVersion={filterVersion}
      options={{
        unstable_headerRightItems: () => [
          withNativeGlassHeaderItem({
            accessibilityLabel: "Filter settings environments and projects",
            icon: { name: filterIcon, type: "sfSymbol" },
            label: "",
            type: "menu",
            menu: {
              title: "Settings scope",
              items: [
                {
                  type: "submenu",
                  label:
                    selectedIds === null
                      ? "All environments"
                      : `${selectedTargets.length} ${selectedTargets.length === 1 ? "environment" : "environments"}`,
                  items: [
                    {
                      type: "action",
                      label: "All connected environments",
                      state: selectedIds === null ? "on" : undefined,
                      onPress: selectAll,
                    },
                    ...availableTargets.map((entry) => ({
                      type: "action" as const,
                      label: entry.label,
                      description: entry.displayUrl ?? undefined,
                      state: selectedIds?.has(entry.environmentId) ? ("on" as const) : undefined,
                      onPress: () => toggleEnvironment(entry.environmentId),
                    })),
                  ],
                },
                {
                  type: "submenu",
                  label:
                    selectableProjectGroups.find((group) => group.key === selectedProjectKey)
                      ?.label ??
                    (selectedProjectKey === null ? "All projects" : "Unavailable project"),
                  items: [
                    {
                      type: "action",
                      label: "All projects",
                      state: selectedProjectKey === null ? "on" : undefined,
                      onPress: () => selectProject(null),
                    },
                    ...selectableProjectGroups.map((group) => ({
                      type: "action" as const,
                      label: group.label,
                      state: selectedProjectKey === group.key ? ("on" as const) : undefined,
                      onPress: () => selectProject(group.key),
                    })),
                  ],
                },
              ],
            },
          }),
          ...(closeSettings
            ? [
                withNativeGlassHeaderItem({
                  accessibilityLabel: "Close settings",
                  icon: { name: "xmark", type: "sfSymbol" },
                  identifier: "settings-close",
                  label: "",
                  onPress: () => navigation.goBack(),
                  type: "button",
                }),
              ]
            : []),
        ],
      }}
    />
  );
}

export function AndroidSettingsEnvironmentFilter() {
  const {
    availableTargets,
    selectedIds,
    selectAll,
    toggleEnvironment,
    selectableProjectGroups,
    selectedProjectKey,
    selectProject,
  } = useSettingsEnvironmentFilter();
  const filterIcon =
    selectedIds === null && selectedProjectKey === null
      ? "line.3.horizontal.decrease"
      : "line.3.horizontal.decrease.circle.fill";

  return (
    <ControlPillMenu
      accessible
      accessibilityRole="button"
      accessibilityLabel="Filter settings environments and projects"
      title="Settings scope"
      actions={[
        {
          id: "all",
          title: "All connected environments",
          state: selectedIds === null ? ("on" as const) : ("off" as const),
        },
        ...availableTargets.map((entry) => ({
          id: `environment:${entry.environmentId}`,
          title: `Environment · ${entry.label}`,
          subtitle: entry.displayUrl ?? undefined,
          state: selectedIds?.has(entry.environmentId) ? ("on" as const) : ("off" as const),
        })),
        {
          id: "project:all",
          title: "All projects",
          state: selectedProjectKey === null ? ("on" as const) : ("off" as const),
        },
        ...selectableProjectGroups.map((group) => ({
          id: `project:${group.key}`,
          title: `Project · ${group.label}`,
          state: selectedProjectKey === group.key ? ("on" as const) : ("off" as const),
        })),
      ]}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === "all") selectAll();
        else if (nativeEvent.event === "project:all") selectProject(null);
        else if (nativeEvent.event.startsWith("project:")) {
          const group = selectableProjectGroups.find(
            (entry) => `project:${entry.key}` === nativeEvent.event,
          );
          if (group) selectProject(group.key);
        } else {
          const target = availableTargets.find(
            (entry) => `environment:${entry.environmentId}` === nativeEvent.event,
          );
          if (target) toggleEnvironment(target.environmentId);
        }
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Filter settings environments and projects"
        className="size-11 items-center justify-center rounded-full"
      >
        <SymbolView name={filterIcon} size={22} tintColorClassName="accent-icon" />
      </Pressable>
    </ControlPillMenu>
  );
}

/**
 * The settings scope filter, as an `AppBar` menu. A page without project settings passes
 * `projects: false`, which leaves a picked project alone and doesn't show it.
 */
export function useSettingsEnvironmentMenu({
  projects = true,
}: { readonly projects?: boolean } = {}): AppBarMenu {
  const gt = useGT();
  const {
    availableTargets,
    selectedTargets,
    selectedIds,
    selectAll,
    toggleEnvironment,
    selectableProjectGroups,
    selectedProjectKey,
    selectProject,
  } = useSettingsEnvironmentFilter();
  const environments = [
    {
      id: "all",
      title: gt`All connected environments`,
      selected: selectedIds === null,
      onPress: selectAll,
    },
    ...availableTargets.map((entry) => ({
      id: `environment:${entry.environmentId}`,
      title: entry.label,
      icon: ENVIRONMENT_MACHINE_SYMBOLS[resolveEnvironmentMachineKind(entry.serverConfig)],
      subtitle: entry.displayUrl ?? undefined,
      // Only "All" is ticked in all mode, so picking an environment narrows to it.
      selected: selectedIds?.has(entry.environmentId) === true,
      onPress: () => toggleEnvironment(entry.environmentId),
    })),
  ];
  return {
    title: projects
      ? gt`Filter settings environments and projects`
      : gt`Filter settings environments`,
    icon:
      selectedIds === null && (!projects || selectedProjectKey === null)
        ? "line.3.horizontal.decrease"
        : "line.3.horizontal.decrease.circle.fill",
    items: !projects
      ? environments
      : [
          {
            id: "environments",
            title:
              selectedIds === null
                ? gt`All environments`
                : gt`${plural(
                    { count: selectedTargets.length },
                    {
                      one: part`${{ count: selectedTargets.length }} environment`,
                      other: part`${{ count: selectedTargets.length }} environments`,
                    },
                  )}`,
            items: environments,
          },
          {
            id: "projects",
            title:
              selectableProjectGroups.find((group) => group.key === selectedProjectKey)?.label ??
              (selectedProjectKey === null ? gt`All projects` : gt`Unavailable project`),
            items: [
              {
                id: "project:all",
                title: gt`All projects`,
                selected: selectedProjectKey === null,
                onPress: () => selectProject(null),
              },
              ...selectableProjectGroups.map((group) => ({
                id: `project:${group.key}`,
                title: group.archived ? gt`${{ project: group.label }} · Archived` : group.label,
                selected: selectedProjectKey === group.key,
                onPress: () => selectProject(group.key),
              })),
            ],
          },
        ],
  };
}
