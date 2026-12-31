import { PullRequestGlyph } from "../pull-requests/pullRequestGlyphs";
import { ScreenScrollView as ScrollView } from "../../components/ScreenScrollView";
import { StackActions, useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { Platform, View } from "react-native";
import { deriveProjectGroupLabel } from "@t3tools/client-runtime/state/project-grouping";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAdaptiveWorkspaceLayout } from "../layout/AdaptiveWorkspaceLayout";
import { NativeHeaderToolbar } from "../../native/StackHeader";
import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsScreen } from "./components/SettingsScreen";
import {
  AndroidSettingsEnvironmentFilter,
  SettingsEnvironmentFilterHeader,
} from "./components/SettingsEnvironmentFilterHeader";
import { useSettingsEnvironmentFilter } from "./settings-environment-filter";

// ViewCode keeps Settings as a sheet over the workspace (its own navigation), listing the pages
// upstream's Settings tab opens that work without the upstream workspace shell.
export function SettingsRouteScreen() {
  const gt = useGT();
  const navigation = useNavigation();
  const { layout } = useAdaptiveWorkspaceLayout();
  const content = <SettingsHomeScreen />;

  return (
    <>
      {Platform.OS === "ios" && layout.usesSplitView ? (
        <NativeHeaderToolbar placement="left">
          <NativeHeaderToolbar.Button
            accessibilityLabel={gt`Go back`}
            icon="chevron.left"
            onPress={() => navigation.goBack()}
          />
        </NativeHeaderToolbar>
      ) : null}
      <SettingsEnvironmentFilterHeader closeSettings />
      {Platform.OS === "android" ? (
        <SettingsScreen title={gt`Settings`} trailing={<AndroidSettingsEnvironmentFilter />}>
          {content}
        </SettingsScreen>
      ) : (
        content
      )}
    </>
  );
}

function SettingsHomeScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const { savedConnectionsById } = useSavedRemoteConnections();
  const environmentCount = Object.keys(savedConnectionsById).length;

  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-4"
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 18) + 18,
        }}
      >
        <SettingsSection title={gt`Connections`}>
          <SettingsRow
            icon="desktopcomputer"
            label={gt`Environments`}
            value={`${environmentCount}`}
            valuePosition="trailing"
            target="SettingsEnvironments"
          />
          <SettingsRow
            icon="person.2"
            label={gt`Sharing & access`}
            target="SettingsAccess"
            disabled={environmentCount === 0}
          />
          <SettingsRow icon="bell.badge" label={gt`Notifications`} target="SettingsNotifications" />
        </SettingsSection>

        <SettingsIndexSections />
      </ScrollView>
    </View>
  );
}

function SettingsIndexSections() {
  const gt = useGT();
  const navigation = useNavigation();
  const { selectedTargets, projectGroups, selectedProjectKey } = useSettingsEnvironmentFilter();
  const noServerTargets = selectedTargets.length === 0;
  const selectedProject = projectGroups.find((group) => group.key === selectedProjectKey);
  const scopedProjectMembers =
    selectedProject?.members
      .map((member) => member.project)
      .filter((project) =>
        selectedTargets.some((target) => target.environmentId === project.environmentId),
      ) ?? [];
  const projectLabel =
    selectedProject && scopedProjectMembers.length > 0
      ? deriveProjectGroupLabel({
          groupKey: selectedProject.key,
          representative: scopedProjectMembers[0]!,
          members: scopedProjectMembers,
        })
      : (selectedProject?.label ?? gt`Unavailable project`);
  return (
    <>
      <SettingsSection title={gt`Interface`}>
        <SettingsRow icon="paintbrush" label={gt`Appearance`} target="SettingsAppearance" />
        <SettingsRow icon="file.diff" label={gt`Diffs`} target="SettingsDiffs" />
        <SettingsRow icon="globe" label={gt`Language`} target="SettingsLanguage" />
        {Platform.OS === "ios" ? (
          <SettingsRow icon="keyboard" label={gt`Keyboard`} target="SettingsKeyboard" />
        ) : null}
      </SettingsSection>

      <SettingsSection title={gt`Projects & threads`}>
        {selectedProjectKey !== null ? (
          <SettingsRow
            icon="folder"
            label={gt`Overview`}
            value={projectLabel}
            target="SettingsProjectOverview"
          />
        ) : null}
        <SettingsRow
          icon={PullRequestGlyph.pullRequest}
          label={gt`Pull requests`}
          // popTo returns to an open list instead of stacking a second one.
          onPress={() => navigation.dispatch(StackActions.popTo("PullRequests"))}
        />
        <SettingsRow icon="folder" label={gt`Organization`} target="SettingsOrganization" />
        <SettingsRow icon="archivebox" label={gt`Archived Threads`} target="SettingsArchive" />
        <SettingsRow
          icon="tray.and.arrow.down"
          label={gt`Import past sessions`}
          target="SettingsImportSessions"
        />
      </SettingsSection>

      <SettingsSection title={gt`Server settings`}>
        <SettingsRow
          icon="person.crop.circle"
          label={gt`Providers`}
          target="SettingsProviderAccounts"
          disabled={noServerTargets}
        />
        <SettingsRow
          icon="wrench.and.screwdriver"
          label={gt`Tools`}
          target="SettingsTools"
          disabled={noServerTargets}
        />
        <SettingsRow
          icon="text.bubble"
          label={gt`Threads`}
          target="SettingsThreads"
          disabled={noServerTargets}
        />
        <SettingsRow
          icon="arrow.triangle.branch"
          label={gt`Source control & issues`}
          target="SettingsEnvironmentSourceControl"
          disabled={noServerTargets}
        />
        <SettingsRow
          icon="square.on.square"
          label={gt`Worktrees`}
          target="SettingsWorktrees"
          disabled={noServerTargets}
        />
        <SettingsRow
          icon="arrow.clockwise"
          label={gt`Maintenance`}
          target="SettingsEnvironmentMaintenance"
          disabled={noServerTargets}
        />
      </SettingsSection>

      <SettingsSection title={gt`App`}>
        <SettingsRow icon="chart.bar.xaxis" label={gt`Usage`} target="SettingsUsage" />
        <SettingsRow icon="flask" label={gt`Labs`} target="SettingsLabs" />
        <SettingsRow icon="info.circle" label={gt`About ViewCode`} target="SettingsAbout" />
      </SettingsSection>
    </>
  );
}
