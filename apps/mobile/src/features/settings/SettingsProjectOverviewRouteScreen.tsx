import { ScreenScrollView as ScrollView } from "../../components/ScreenScrollView";
import { AppText as Text, AppTextInput } from "../../components/AppText";
import { ProjectFavicon } from "../../components/ProjectFavicon";
import { deriveProjectGroupLabel } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import { useNavigation } from "@react-navigation/native";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cn } from "../../lib/cn";
import {
  PROJECT_COLORS,
  projectColorsUsedElsewhere,
  projectIconColorClassNames,
} from "../../lib/projectIcon";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import {
  AndroidSettingsEnvironmentFilter,
  SettingsEnvironmentFilterHeader,
} from "./components/SettingsEnvironmentFilterHeader";
import { useSettingsEnvironmentFilter, type SettingsTarget } from "./settings-environment-filter";

export function SettingsProjectOverviewRouteScreen() {
  const insets = useSafeAreaInsets();
  const { selectedTargets, projectGroups, selectedProjectKey } = useSettingsEnvironmentFilter();
  const group = projectGroups.find((entry) => entry.key === selectedProjectKey);
  const selectedEnvironmentIds = new Set(selectedTargets.map((entry) => entry.environmentId));
  const members =
    group?.members
      .map((entry) => entry.project)
      .filter((project) => selectedEnvironmentIds.has(project.environmentId)) ?? [];

  return (
    <>
      <SettingsEnvironmentFilterHeader />
      <SettingsScreen title="Project overview" trailing={<AndroidSettingsEnvironmentFilter />}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          className="flex-1"
          contentContainerClassName="gap-6 px-5 pt-4"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
        >
          {members.length === 0 ? (
            <Text className="px-2 text-base text-foreground-muted">
              This project has no checkout on the selected connected environments. Change the filter
              above.
            </Text>
          ) : (
            <ProjectOverviewContent
              groupKey={selectedProjectKey ?? ""}
              key={`${selectedProjectKey}:${members.map((member) => member.id).join(",")}`}
              members={members}
              environments={selectedTargets}
              colorsUsedElsewhere={projectColorsUsedElsewhere(
                projectGroups,
                selectedProjectKey ?? "",
              )}
            />
          )}
        </ScrollView>
      </SettingsScreen>
    </>
  );
}

function ProjectOverviewContent(props: {
  readonly groupKey: string;
  readonly members: readonly EnvironmentProject[];
  readonly environments: readonly SettingsTarget[];
  readonly colorsUsedElsewhere: ReadonlySet<ProjectIconColor>;
}) {
  const navigation = useNavigation();
  // Kept per checkout's server, so each environment that learns one has its own.
  const reviewSkillMembers = props.members.filter(
    (member) =>
      props.environments.find((entry) => entry.environmentId === member.environmentId)?.serverConfig
        .environment.capabilities.reviewSkill === true,
  );
  const representative = props.members[0]!;
  const displayName = deriveProjectGroupLabel({
    groupKey: props.groupKey,
    representative,
    members: props.members,
  });
  const [draftName, setDraftName] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const updateProject = useAtomCommand(projectEnvironment.update, {
    label: "project name update",
    reportFailure: true,
  });
  const updateProjectColor = useAtomCommand(projectEnvironment.update, {
    label: "project color update",
    reportFailure: true,
  });
  const projectColor =
    props.members.find((member) => member.projectColor != null)?.projectColor ?? null;
  // Written to every checkout shown, like the name.
  const saveColor = (nextColor: ProjectIconColor | null) => {
    if (isSaving || nextColor === projectColor) return;
    setIsSaving(true);
    void Promise.all(
      props.members.map((member) =>
        updateProjectColor({
          environmentId: member.environmentId,
          input: { projectId: member.id, projectColor: nextColor },
        }),
      ),
    ).finally(() => setIsSaving(false));
  };
  const nextName = (draftName ?? displayName).trim();
  const canSave = !isSaving && nextName.length > 0 && nextName !== displayName;

  const saveName = () => {
    if (!canSave) return;
    setIsSaving(true);
    void (async () => {
      try {
        const results = await Promise.all(
          props.members.map((member) =>
            updateProject({
              environmentId: member.environmentId,
              input: { projectId: member.id, title: nextName },
            }),
          ),
        );
        if (results.every((result) => result._tag !== "Failure")) setDraftName(null);
      } finally {
        setIsSaving(false);
      }
    })();
  };

  return (
    <>
      <View className="flex-row items-center gap-4 px-2">
        <ProjectFavicon
          environmentId={representative.environmentId}
          projectTitle={representative.title}
          workspaceRoot={representative.workspaceRoot}
          faviconPath={representative.faviconPath}
          projectIcon={representative.projectIcon}
          size={48}
        />
        <View className="min-w-0 flex-1">
          <Text className="text-xl font-t3-semibold text-foreground" numberOfLines={2}>
            {displayName}
          </Text>
          <Text className="text-sm text-foreground-muted">
            {props.members.length === 1 ? "1 checkout" : `${props.members.length} checkouts`}
          </Text>
        </View>
      </View>

      <SettingsSection title="Project">
        <View className="gap-3 p-4">
          <Text className="text-sm font-t3-medium text-foreground-muted">Name</Text>
          <View className="flex-row items-center gap-3">
            <AppTextInput
              accessibilityLabel="Project name"
              className="min-h-11 min-w-0 flex-1 rounded-xl border-continuous bg-card px-3 text-base text-foreground"
              value={draftName ?? displayName}
              onChangeText={setDraftName}
              onSubmitEditing={saveName}
              returnKeyType="done"
              editable={!isSaving}
            />
            {canSave ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save project name"
                onPress={saveName}
                className="rounded-full bg-subtle-strong px-4 py-2 active:opacity-70"
              >
                <Text className="text-sm font-t3-medium text-foreground">Save</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <View className="gap-3 border-t border-border-subtle p-4">
          <Text className="text-sm font-t3-medium text-foreground-muted">Color</Text>
          <View className="flex-row flex-wrap gap-2">
            <ColorSwatch
              label="Default"
              selected={projectColor === null}
              onPress={() => saveColor(null)}
            >
              <View className="size-6 rounded-full border border-dashed border-foreground-muted" />
            </ColorSwatch>
            {PROJECT_COLORS.map((color) => {
              const used = props.colorsUsedElsewhere.has(color);
              const name = color.charAt(0).toUpperCase() + color.slice(1);
              return (
                <ColorSwatch
                  key={color}
                  label={used ? `${name}, used by another project` : name}
                  selected={projectColor === color}
                  onPress={() => saveColor(color)}
                >
                  <View
                    className={cn("size-6 rounded-full", projectIconColorClassNames(color).swatch)}
                  />
                  {used ? (
                    <View className="absolute top-0.5 right-0.5 size-2 rounded-full bg-foreground" />
                  ) : null}
                </ColorSwatch>
              );
            })}
          </View>
          <Text className="text-xs text-foreground-muted">
            Marks the project's folder. A dot marks colors other projects use.
          </Text>
        </View>
      </SettingsSection>

      {reviewSkillMembers.length > 0 ? (
        <SettingsSection title="Review skill">
          {reviewSkillMembers.map((member) => (
            <SettingsRow
              key={`${member.environmentId}:${member.id}`}
              icon="brain"
              label="Lessons from history"
              value={
                props.environments.find((entry) => entry.environmentId === member.environmentId)
                  ?.label
              }
              onPress={() =>
                navigation.navigate("ProjectReviewSkill", {
                  environmentId: member.environmentId,
                  projectId: member.id,
                })
              }
            />
          ))}
        </SettingsSection>
      ) : null}

      <SettingsSection title="Checkouts">
        {props.members.map((member, index) => {
          const environment = props.environments.find(
            (entry) => entry.environmentId === member.environmentId,
          );
          return (
            <View
              key={`${member.environmentId}:${member.id}`}
              className={index === 0 ? "gap-1 p-4" : "gap-1 border-t border-border-subtle p-4"}
            >
              <Text
                className={
                  Platform.OS === "android"
                    ? "text-base text-foreground"
                    : "text-lg text-foreground"
                }
              >
                {environment?.label ?? "Environment"}
              </Text>
              {environment?.displayUrl ? (
                <Text className="text-sm leading-normal text-foreground-muted">
                  {environment.displayUrl}
                </Text>
              ) : null}
              <Text className="text-sm leading-normal text-foreground-muted" selectable>
                {member.workspaceRoot}
              </Text>
            </View>
          );
        })}
      </SettingsSection>
    </>
  );
}

function ColorSwatch(props: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      className={cn(
        "size-9 items-center justify-center rounded-full border-2 active:opacity-70",
        props.selected ? "border-foreground" : "border-transparent",
      )}
    >
      {props.children}
    </Pressable>
  );
}
