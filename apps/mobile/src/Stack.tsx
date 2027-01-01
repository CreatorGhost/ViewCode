import {
  createPathConfigForStaticNavigation,
  getPathFromState,
  NavigationState,
  StackActions,
  useNavigation,
  type StaticParamList,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  createNativeStackScreen,
  type NativeStackNavigationOptions,
} from "@react-navigation/native-stack";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useResolveClassNames } from "uniwind";

import { AppText as Text } from "./components/AppText";
import { getCompactBrandHeaderOptions } from "./components/CompactBrandTitle";
import { HomeRouteScreen } from "./features/home/HomeRouteScreen";
import {
  RenderErrorBoundary,
  RenderFailureView,
  type RenderFailureProps,
} from "./components/RenderErrorBoundary";
import { ArchivedThreadsRouteScreen } from "./features/archive/ArchivedThreadsRouteScreen";
import { setAgentNotificationPathname } from "./features/agent-awareness/notificationNavigation";
import { recordAppShortcutNavigationState } from "./features/shortcuts/appShortcutsRuntime";
import { useDirectPushRegistration } from "./features/agent-awareness/useDirectPushRegistration";
import { AttachmentFileScreen } from "./features/files/AttachmentFileScreen";
import { ThreadFilesTreeScreen, ThreadFileScreen } from "./features/files/ThreadFilesRouteScreen";
import { AdaptiveWorkspaceLayout } from "./features/layout/AdaptiveWorkspaceLayout";
import {
  HardwareKeyboardCommandOverlay,
  HardwareKeyboardCommandProvider,
} from "./features/keyboard/HardwareKeyboardCommandProvider";
import { ReviewCommentComposerSheet } from "./features/review/ReviewCommentComposerSheet";
import { ReviewFindingsRouteScreen } from "./features/review/findings/ReviewFindingsRouteScreen";
import { ReviewFixSheet } from "./features/review/findings/ReviewFixSheet";
import { ReviewPostSheet } from "./features/review/findings/ReviewPostSheet";
import { ReviewCommitSheet } from "./features/review/agent/ReviewCommitSheet";
import { ProjectReviewSkillRouteScreen } from "./features/review/skill/ProjectReviewSkillRouteScreen";
import { ReviewSheet } from "./features/review/ReviewSheet";
import { ThreadTerminalRouteScreen } from "./features/terminal/ThreadTerminalRouteScreen";
import { DevicePreviewRouteScreen } from "./features/devices/DevicePreviewRouteScreen";
import { GitBranchesSheet } from "./features/threads/git/GitBranchesSheet";
import { GitCommitSheet } from "./features/threads/git/GitCommitSheet";
import { GitConfirmSheet } from "./features/threads/git/GitConfirmSheet";
import { GitOverviewSheet } from "./features/threads/git/GitOverviewSheet";
import {
  PullRequestRouteScreen,
  PullRequestFileRouteScreen,
} from "./features/pull-requests/PullRequestRouteScreen";
import { PullRequestFilesSheet } from "./features/pull-requests/PullRequestFiles";
import { PullRequestReviewSheet } from "./features/pull-requests/PullRequestReviewSheet";
import { PullRequestGuideStopScreen } from "./features/pull-requests/guide/PullRequestGuideScreen";
import { PullRequestLabelsScreen } from "./features/pull-requests/PullRequestLabelsScreen";
import { PullRequestEditScreen } from "./features/pull-requests/PullRequestEditScreen";
import { PullRequestFilterSearchScreen } from "./features/pull-requests/PullRequestFilterSearchScreen";
import { IssueAssigneesScreen } from "./features/issues/IssueAssigneesScreen";
import { IssueEditScreen } from "./features/issues/IssueEditScreen";
import { IssueLabelsScreen } from "./features/issues/IssueLabelsScreen";
import { IssueFilterSearchScreen } from "./features/issues/IssueFilterSearchScreen";
import { IssueRouteScreen } from "./features/issues/IssueRouteScreen";
import { LinkedThreadSheet } from "./features/threads/LinkedThreadSheet";
import { WorkflowRunRouteScreen } from "./features/workflows/WorkflowRunRouteScreen";
import { WorkflowStepSheet } from "./features/workflows/WorkflowStepSheet";
import { PullRequestsRouteScreen } from "./features/pull-requests/PullRequestsRouteScreen";
import { PullRequestReviewersScreen } from "./features/pull-requests/PullRequestReviewersScreen";
import { PullRequestInlineCommentScreen } from "./features/pull-requests/PullRequestInlineCommentScreen";
import { PullRequestDiscussionScreen } from "./features/pull-requests/PullRequestDiscussionScreen";
import { ThreadHandoffSheet } from "./features/threads/ThreadHandoffSheet";
import { ThreadPullRequestsSheet } from "./features/threads/ThreadPullRequestsSheet";
import { SideChatSheet } from "./features/sidechat/SideChatSheet";
import { ThreadRouteScreen } from "./features/threads/ThreadRouteScreen";
import { ConnectionsRouteScreen } from "./features/connection/ConnectionsRouteScreen";
import { ConnectionsNewRouteScreen } from "./features/connection/ConnectionsNewRouteScreen";
import { AddProjectDestinationRoute } from "./features/projects/AddProjectDestinationRoute";
import { AddProjectLocalRoute } from "./features/projects/AddProjectLocalRoute";
import { AddProjectNewRoute } from "./features/projects/AddProjectNewRoute";
import { AddProjectRepositoryRoute } from "./features/projects/AddProjectRepositoryRoute";
import { AddProjectSourceRoute } from "./features/projects/AddProjectSourceRoute";
import { NewTaskDraftRouteScreen } from "./features/threads/NewTaskDraftRouteScreen";
import {
  NewTaskBranchPickerRouteScreen,
  NewTaskEnvironmentPickerRouteScreen,
} from "./features/threads/NewTaskContextPickerScreens";
import {
  ExistingThreadSettingsRouteProvider,
  ExistingThreadSettingsRouteScreen,
  NewTaskThreadSettingsRouteScreen,
} from "./features/threads/ThreadSettingsSheet";
import { NewTaskFlowProvider } from "./features/threads/new-task-flow-provider";
import { NewTaskRouteScreen } from "./features/threads/NewTaskRouteScreen";
import { SettingsAccessClientRouteScreen } from "./features/settings/access/SettingsAccessClientRouteScreen";
import {
  SettingsAccessPermissionsRouteScreen,
  SettingsAccessRouteScreen,
} from "./features/settings/access/SettingsAccessRouteScreen";
import { SettingsPairingLinkRouteScreen } from "./features/settings/access/SettingsPairingLinkRouteScreen";
import { SettingsAppearanceRouteScreen } from "./features/settings/SettingsAppearanceRouteScreen";
import { SettingsConnectionRouteScreen } from "./features/settings/SettingsConnectionRouteScreen";
import { SettingsDiffsRouteScreen } from "./features/settings/SettingsDiffsRouteScreen";
import {
  SettingsEnvironmentDiagnosisRouteScreen,
  SettingsLinkedEnvironmentsRouteScreen,
  SettingsPullRequestRoutingRouteScreen,
} from "./features/settings/SettingsEnvironmentSubpages";
import { SettingsLinkEnvironmentRouteScreen } from "./features/settings/SettingsLinkEnvironmentRouteScreen";
import { SettingsModelPickerRouteScreen } from "./features/settings/SettingsModelPickerRouteScreen";
import { SettingsModelRouteScreen } from "./features/settings/ModelSetting";
import { SettingsProviderAccountsRouteScreen } from "./features/settings/SettingsProviderAccountsRouteScreen";
import { SettingsProviderEnvironmentsRouteScreen } from "./features/settings/SettingsProviderEnvironmentsRouteScreen";
import { SettingsProviderModelsRouteScreen } from "./features/settings/SettingsProviderModelsRouteScreen";
import { SettingsProviderRouteScreen } from "./features/settings/SettingsProviderRouteScreen";
import { SettingsProviderSessionsRouteScreen } from "./features/settings/SettingsProviderSessionsRouteScreen";
import { SettingsTextGeneratorModelsRouteScreen } from "./features/settings/SettingsTextGeneratorModelsRouteScreen";
import { SettingsTextGeneratorRouteScreen } from "./features/settings/SettingsTextGeneratorRouteScreen";
import { SettingsToolsRouteScreen } from "./features/settings/SettingsToolsRouteScreen";
import { SettingsToolsServerRouteScreen } from "./features/settings/SettingsToolsServerRouteScreen";
import { SettingsUsageSourceRouteScreen } from "./features/settings/SettingsUsageSourceRouteScreen";
import { SettingsClientStorageRouteScreen } from "./features/settings/SettingsClientStorageRouteScreen";
import { SettingsDiagnosticsRouteScreen } from "./features/diagnostics/SettingsDiagnosticsRouteScreen";
import { SettingsEnvironmentDetailRouteScreen } from "./features/settings/SettingsEnvironmentDetailRouteScreen";
import { SettingsEnvironmentsRouteScreen } from "./features/settings/SettingsEnvironmentsRouteScreen";
import {
  SettingsEnvironmentMaintenanceRouteScreen,
  SettingsEnvironmentSourceControlRouteScreen,
  SettingsThreadsRouteScreen,
  SettingsWorktreesRouteScreen,
} from "./features/settings/SettingsServerControlsRouteScreen";
import { SettingsLabsRouteScreen } from "./features/settings/ThreadSettingsSections";
import {
  SettingsIssueTrackerOverviewRouteScreen,
  SettingsIssueTrackerRouteScreen,
  SettingsSourceControlHostRouteScreen,
  SettingsSourceControlProviderRouteScreen,
} from "./features/settings/SettingsSourceControlDetailRouteScreens";
import { SettingsLanguageRouteScreen } from "./features/settings/SettingsLanguageRouteScreen";
import { SettingsKeyboardRouteScreen } from "./features/settings/SettingsKeyboardRouteScreen";
import { SettingsLegalRouteScreen } from "./features/settings/SettingsLegalRouteScreen";
import {
  SettingsOpenSourceLicenseRouteScreen,
  SettingsOpenSourceLicensesRouteScreen,
} from "./features/settings/SettingsOpenSourceLicensesRouteScreen";
import { SettingsProjectGroupingRouteScreen } from "./features/settings/SettingsProjectGroupingRouteScreen";
import { SettingsProjectOverviewRouteScreen } from "./features/settings/SettingsProjectOverviewRouteScreen";
import { UsageLimitAccountScreen } from "./features/usage/UsageLimitsPooled";
import { UsageRouteScreen } from "./features/usage/UsageRouteScreen";
import { SettingsAboutRouteScreen } from "./features/settings/SettingsAboutRouteScreen";
import { ImportSessionsRouteScreen } from "./features/agentSessions/ImportSessionsRouteScreen";
import { SettingsNotificationsRouteScreen } from "./features/settings/SettingsNotificationsRouteScreen";
import { SettingsRouteScreen } from "./features/settings/SettingsRouteScreen";
import { SettingsEnvironmentFilterProvider } from "./features/settings/settings-environment-filter";
import { ShowcaseCaptureCoordinator } from "./features/showcase/ShowcaseCaptureCoordinator";
import {
  SettingsLegalDocumentCloseHeaderButton,
  SettingsLegalDocumentExternalHeaderButton,
} from "./features/settings/components/SettingsLegalDocumentRouteScreen";
import { useIncomingShare } from "./features/sharing/IncomingShareProvider";
import {
  EMPTY_INCOMING_SHARE_PRESENTATION_STATE,
  transitionIncomingSharePresentation,
} from "./features/sharing/incoming-share-presentation";
import { NATIVE_LIQUID_GLASS_SUPPORTED } from "./native/native-glass";
import { deriveLayout } from "./lib/viewcodeLayout";
import { nativeHeaderScrollEdgeEffects } from "./native/StackHeader";
import { useThreadOutboxDrain } from "./state/use-thread-outbox-drain";

/**
 * Form sheets inherit the live React Navigation palette supplied by App. Each
 * presented route paints its content with bg-sheet, including nested pushes.
 */
const FORM_SHEET_PRESENTATION_OPTIONS = {
  presentation: "formSheet" as const,
};

const HEADER_SCROLL_EDGE_EFFECTS = nativeHeaderScrollEdgeEffects(Platform.OS, Platform.Version);

type AppScreenOptions = NativeStackNavigationOptions & {
  readonly unstable_navigationItemStyle?: "editor";
};

// Shared header presets. Screens only override genuinely dynamic values (titles,
// subtitles, toolbar items, search callbacks) via NativeStackScreenOptions.
//
// GLASS: transparent header over the screen's primary scroll view on supported
// iOS versions. Pre-glass iOS gets the same solid material as internal-scroll
// surfaces so content is laid out below the bar instead of underlapping it.
const GLASS_HEADER_OPTIONS: AppScreenOptions = {
  headerBackButtonDisplayMode: "minimal",
  headerBackTitle: "",
  headerLargeTitle: false,
  headerShadowVisible: false,
  headerShown: true,
  headerStyle: NATIVE_LIQUID_GLASS_SUPPORTED ? { backgroundColor: "transparent" } : undefined,
  headerTitleStyle: { fontSize: 18, fontWeight: "800" },
  headerTransparent: NATIVE_LIQUID_GLASS_SUPPORTED,
  scrollEdgeEffects: NATIVE_LIQUID_GLASS_SUPPORTED ? HEADER_SCROLL_EDGE_EFFECTS : undefined,
  unstable_navigationItemStyle: NATIVE_LIQUID_GLASS_SUPPORTED ? "editor" : undefined,
};

// SOLID: opaque sheet-colored header for surfaces whose content scrolls internally
// (file viewer, terminal, review) — there is nothing for glass to sample there.
const SOLID_HEADER_OPTIONS: AppScreenOptions = {
  headerBackButtonDisplayMode: "minimal",
  headerBackTitle: "",
  headerLargeTitle: false,
  headerShadowVisible: false,
  headerShown: true,
  headerTitleStyle: { fontSize: 18, fontWeight: "800" },
  headerTransparent: false,
  unstable_navigationItemStyle: Platform.OS === "ios" ? "editor" : undefined,
};

// Android PR screens render their own Material toolbar.
const PULL_REQUEST_HEADER_OPTIONS: AppScreenOptions = {
  ...GLASS_HEADER_OPTIONS,
  headerShown: Platform.OS !== "android",
};

// Solid header variant for screens inside sheets (centered title, no editor style).
const SEARCH_SHEET_OPTIONS: AppScreenOptions = {
  ...FORM_SHEET_PRESENTATION_OPTIONS,
  sheetAllowedDetents: [0.75, 0.92],
  sheetGrabberVisible: true,
  headerShown: false,
};

const EDIT_SHEET_OPTIONS: AppScreenOptions = {
  ...FORM_SHEET_PRESENTATION_OPTIONS,
  sheetAllowedDetents: [0.75, 0.92],
  sheetGrabberVisible: true,
  headerShown: false,
};

const SHEET_SOLID_HEADER_OPTIONS: AppScreenOptions = {
  ...SOLID_HEADER_OPTIONS,
  unstable_navigationItemStyle: undefined,
};

// A native glass header for a sheet screen whose primary child is a scroll
// view. The centered sheet title stays stable while UIKit supplies scroll-edge
// fading from that child.
const SHEET_GLASS_HEADER_OPTIONS: AppScreenOptions = {
  ...GLASS_HEADER_OPTIONS,
  unstable_navigationItemStyle: undefined,
};

// A searchable picker over a Settings page. A form sheet on Android leaves the page's header
// peeking above it once the keyboard opens, so there it is pushed.
const SETTINGS_PICKER_SHEET_OPTIONS: AppScreenOptions = {
  ...SHEET_GLASS_HEADER_OPTIONS,
  headerBackVisible: false,
  ...(Platform.OS === "android"
    ? { presentation: "card" as const }
    : {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.75, 0.92],
        sheetGrabberVisible: true,
      }),
};

const LEGAL_DOCUMENT_HEADER_OPTIONS: AppScreenOptions = {
  ...SHEET_SOLID_HEADER_OPTIONS,
  headerBackVisible: false,
  headerLeft: SettingsLegalDocumentCloseHeaderButton,
  headerRight: () => <SettingsLegalDocumentExternalHeaderButton />,
  presentation: "fullScreenModal",
};

const SettingsContentStack = createNativeStackNavigator({
  initialRouteName: "Settings",
  screenOptions: {
    ...GLASS_HEADER_OPTIONS,
    // Sheets read better with the iOS-default centered title (no editor style).
    unstable_navigationItemStyle: undefined,
  },
  screens: {
    Settings: createNativeStackScreen({
      screen: SettingsRouteScreen,
      linking: "",
      options: {
        title: "Settings",
      },
    }),
    SettingsEnvironments: createNativeStackScreen({
      screen: SettingsEnvironmentsRouteScreen,
      linking: "environments",
      options: {
        title: "Environments",
      },
    }),
    SettingsEnvironmentDetail: createNativeStackScreen({
      screen: SettingsEnvironmentDetailRouteScreen,
      linking: "environments/:environmentId",
      options: { title: "Environment" },
    }),
    SettingsEnvironmentRoute: createNativeStackScreen({
      screen: SettingsConnectionRouteScreen,
      options: { title: "Route" },
    }),
    SettingsEnvironmentDiagnosis: createNativeStackScreen({
      screen: SettingsEnvironmentDiagnosisRouteScreen,
      options: { title: "What went wrong" },
    }),
    SettingsLinkedEnvironments: createNativeStackScreen({
      screen: SettingsLinkedEnvironmentsRouteScreen,
      options: { title: "Linked environments" },
    }),
    SettingsLinkEnvironment: createNativeStackScreen({
      screen: SettingsLinkEnvironmentRouteScreen,
      options: { title: "Link an environment" },
    }),
    SettingsPullRequestRouting: createNativeStackScreen({
      screen: SettingsPullRequestRoutingRouteScreen,
      options: { title: "Pull request routing" },
    }),
    SettingsAccess: createNativeStackScreen({
      screen: SettingsAccessRouteScreen,
      linking: "access",
      options: { title: "Sharing & access" },
    }),
    SettingsAccessClient: createNativeStackScreen({
      screen: SettingsAccessClientRouteScreen,
      options: { title: "Client" },
    }),
    SettingsAccessPermissions: createNativeStackScreen({
      screen: SettingsAccessPermissionsRouteScreen,
      options: { title: "Your permissions" },
    }),
    SettingsPairingLink: createNativeStackScreen({
      screen: SettingsPairingLinkRouteScreen,
      options: { title: "New pairing link" },
    }),
    SettingsProviderAccounts: createNativeStackScreen({
      screen: SettingsProviderAccountsRouteScreen,
      linking: "provider-accounts",
      options: { title: "Providers" },
    }),
    SettingsProviderEnvironments: createNativeStackScreen({
      screen: SettingsProviderEnvironmentsRouteScreen,
      options: { title: "Account" },
    }),
    SettingsProvider: createNativeStackScreen({
      screen: SettingsProviderRouteScreen,
      options: { title: "Provider" },
    }),
    SettingsProviderModels: createNativeStackScreen({
      screen: SettingsProviderModelsRouteScreen,
      options: { title: "Models" },
    }),
    SettingsProviderSessions: createNativeStackScreen({
      screen: SettingsProviderSessionsRouteScreen,
      options: { title: "Native sessions" },
    }),
    SettingsUsageSource: createNativeStackScreen({
      screen: SettingsUsageSourceRouteScreen,
      options: { title: "Usage source" },
    }),
    SettingsTextGenerator: createNativeStackScreen({
      screen: SettingsTextGeneratorRouteScreen,
      options: { title: "Text generator" },
    }),
    SettingsTextGeneratorModels: createNativeStackScreen({
      screen: SettingsTextGeneratorModelsRouteScreen,
      options: SETTINGS_PICKER_SHEET_OPTIONS,
    }),
    SettingsTools: createNativeStackScreen({
      screen: SettingsToolsRouteScreen,
      linking: "tools",
      options: { title: "Tools" },
    }),
    SettingsToolsServer: createNativeStackScreen({
      screen: SettingsToolsServerRouteScreen,
      options: { title: "MCP server" },
    }),
    SettingsModel: createNativeStackScreen({
      screen: SettingsModelRouteScreen,
      options: SETTINGS_PICKER_SHEET_OPTIONS,
    }),
    SettingsModelPicker: createNativeStackScreen({
      screen: SettingsModelPickerRouteScreen,
      options: SETTINGS_PICKER_SHEET_OPTIONS,
    }),
    SettingsDiffs: createNativeStackScreen({
      screen: SettingsDiffsRouteScreen,
      linking: "diffs",
      options: { title: "Diffs" },
    }),
    SettingsSourceControlHost: createNativeStackScreen({
      screen: SettingsSourceControlHostRouteScreen,
      options: { title: "Provider" },
    }),
    SettingsIssueTrackerOverview: createNativeStackScreen({
      screen: SettingsIssueTrackerOverviewRouteScreen,
      options: { title: "Issue tracker" },
    }),
    SettingsEnvironmentSourceControl: createNativeStackScreen({
      screen: SettingsEnvironmentSourceControlRouteScreen,
      linking: "source-control",
      options: { title: "Source control" },
    }),
    SettingsSourceControlProvider: createNativeStackScreen({
      screen: SettingsSourceControlProviderRouteScreen,
      options: { title: "Source control" },
    }),
    SettingsIssueTracker: createNativeStackScreen({
      screen: SettingsIssueTrackerRouteScreen,
      options: { title: "Issue tracker" },
    }),
    SettingsWorktrees: createNativeStackScreen({
      screen: SettingsWorktreesRouteScreen,
      linking: "worktrees",
      options: { title: "Worktrees" },
    }),
    SettingsEnvironmentMaintenance: createNativeStackScreen({
      screen: SettingsEnvironmentMaintenanceRouteScreen,
      linking: "maintenance",
      options: { title: "Maintenance" },
    }),
    SettingsNotifications: createNativeStackScreen({
      screen: SettingsNotificationsRouteScreen,
      linking: "notifications",
      options: { title: "Notifications" },
    }),
    SettingsThreads: createNativeStackScreen({
      screen: SettingsThreadsRouteScreen,
      linking: "threads",
      options: { title: "Threads" },
    }),
    SettingsLabs: createNativeStackScreen({
      screen: SettingsLabsRouteScreen,
      linking: "labs",
      options: { title: "Labs" },
    }),
    SettingsLanguage: createNativeStackScreen({
      screen: SettingsLanguageRouteScreen,
      linking: "language",
      options: { title: "Language" },
    }),
    SettingsAbout: createNativeStackScreen({
      screen: SettingsAboutRouteScreen,
      linking: "about",
      options: { title: "About ViewCode" },
    }),
    SettingsEnvironmentNew: createNativeStackScreen({
      screen: ConnectionsNewRouteScreen,
      linking: "environment-new",
      options: {
        title: "Add Environment",
      },
    }),
    SettingsArchive: createNativeStackScreen({
      screen: ArchivedThreadsRouteScreen,
      linking: "archive",
      options: {
        title: "Archived Threads",
      },
    }),
    SettingsImportSessions: createNativeStackScreen({
      screen: ImportSessionsRouteScreen,
      linking: "import-sessions",
      options: { title: "Import past sessions" },
    }),
    SettingsAppearance: createNativeStackScreen({
      screen: SettingsAppearanceRouteScreen,
      linking: "appearance",
      options: {
        title: "Appearance",
      },
    }),
    SettingsProjectGrouping: createNativeStackScreen({
      screen: SettingsProjectGroupingRouteScreen,
      linking: "project-grouping",
      options: {
        title: "Organization",
      },
    }),
    SettingsOrganization: createNativeStackScreen({
      screen: SettingsProjectGroupingRouteScreen,
      linking: "organization",
      options: {
        title: "Organization",
      },
    }),
    SettingsProjectOverview: createNativeStackScreen({
      screen: SettingsProjectOverviewRouteScreen,
      linking: "project",
      options: { title: "Project overview" },
    }),
    SettingsKeyboard: createNativeStackScreen({
      screen: SettingsKeyboardRouteScreen,
      linking: "keyboard",
      options: {
        title: "Keyboard",
      },
    }),
    SettingsClientStorage: createNativeStackScreen({
      screen: SettingsClientStorageRouteScreen,
      linking: "client-storage",
      options: {
        title: "Client Storage",
      },
    }),
    SettingsDiagnostics: createNativeStackScreen({
      screen: SettingsDiagnosticsRouteScreen,
      linking: "diagnostics",
      options: {
        title: "Diagnostics",
      },
    }),
    // Deliberately the one settings screen with no `linking:` path. Its params
    // are a tap-time snapshot, not a stable resource address: `now` is the
    // wall-clock of the tap, `environmentIds` is the usage screen's local
    // filter selection, and the window id/kind identify freshly aggregated
    // pools. React Navigation round-trips non-path params through the URL as
    // query strings, so a path here would bake in a permanently stale
    // timestamp and filter. The deep linkable surface is the list at
    // `settings/usage`, which rebuilds this state and pushes the detail from a
    // tapped account segment.
    SettingsUsageAccount: createNativeStackScreen({
      screen: UsageLimitAccountScreen,
      options: { title: "Account" },
    }),
    SettingsOpenSourceLicenses: createNativeStackScreen({
      screen: SettingsOpenSourceLicensesRouteScreen,
      linking: "open-source-licenses",
      options: {
        title: "Open source licenses",
      },
    }),
    SettingsOpenSourceLicense: createNativeStackScreen({
      screen: SettingsOpenSourceLicenseRouteScreen,
      linking: "open-source-licenses/:entryKey",
      options: {
        title: "License notice",
      },
    }),
    SettingsUsage: createNativeStackScreen({
      screen: UsageRouteScreen,
      linking: "usage",
      options: {
        title: "Usage",
      },
    }),
  },
});

// The outer stack never owns visible chrome. Settings routes render inside a
// nested stack whose native header remains mounted.
// Keeping bar visibility invariant avoids iOS 26's headerless-to-headered jump.
const SettingsSheetStack = createNativeStackNavigator({
  initialRouteName: "SettingsContent",
  screenOptions: {
    headerShown: false,
  },
  screens: {
    SettingsContent: createNativeStackScreen({
      screen: SettingsContentStack,
      linking: "",
      layout: ({ children }) => (
        // The sheet unmounts when Settings closes, which resets the scope selection.
        <SettingsEnvironmentFilterProvider open>{children}</SettingsEnvironmentFilterProvider>
      ),
    }),
  },
});

// Thread routes live FLAT in the root stack (not in a nested navigator). A nested
// stack means a second UINavigationController with its own UINavigationBar, which
// breaks iOS 26's shared-header morphing between Home and Thread (each pair inside
// one bar morphs; across two bars the whole screen slides). Flat linking paths keep
// the same deep-link URLs the nested config produced.
const THREAD_LINKING_PREFIX = "threads/:environmentId/:threadId";

// New-task / add-project flow: the nested navigator owns the header and pushes
// whether the flow opens in the workspace or in a compact form sheet.
const NewTaskSheetStack = createNativeStackNavigator({
  initialRouteName: "NewTask",
  screenOptions: {
    ...SHEET_GLASS_HEADER_OPTIONS,
    // The form-sheet host owns the one opaque adaptive surface. Child screens
    // and the navigation bar stay transparent over it, avoiding visible color
    // slabs as view controllers move horizontally.
    contentStyle: Platform.OS === "ios" ? { backgroundColor: "transparent" } : undefined,
    // UIKit's default push adds a dimming shadow and independently transitions
    // the navigation bar. Both read as mismatched sheet backgrounds here.
    // simple_push retains native push/pop gestures without either artifact.
    animation: Platform.OS === "ios" ? "simple_push" : undefined,
    animationDuration: Platform.OS === "ios" ? 350 : undefined,
  },
  screens: {
    NewTask: createNativeStackScreen({
      screen: NewTaskRouteScreen,
      linking: "",
      options: {
        title: "Choose project",
      },
    }),
    NewTaskDraft: createNativeStackScreen({
      screen: NewTaskDraftRouteScreen,
      linking: "draft",
      options: {
        headerBackVisible: false,
        title: "",
      },
    }),
    NewTaskEnvironment: createNativeStackScreen({
      screen: NewTaskEnvironmentPickerRouteScreen,
      linking: "draft/environment",
      options: {
        title: "Environment",
      },
    }),
    NewTaskBranch: createNativeStackScreen({
      screen: NewTaskBranchPickerRouteScreen,
      linking: "draft/branch",
      options: {
        title: "Branch",
      },
    }),
    // The same file view the thread composer pushes. A draft has no thread, so it names its
    // own workspace through route params instead of resolving one from a selected thread.
    NewTaskFile: createNativeStackScreen({
      screen: ThreadFileScreen,
      linking: "draft/files/:path*",
      options: SOLID_HEADER_OPTIONS,
    }),
    NewTaskAttachment: createNativeStackScreen({
      screen: AttachmentFileScreen,
      linking: "draft/attachments/:attachmentId",
      options: SOLID_HEADER_OPTIONS,
    }),
    ThreadSettings: createNativeStackScreen({
      screen: NewTaskThreadSettingsRouteScreen,
      linking: "draft/settings",
      options: {
        gestureEnabled: true,
        headerShown: false,
        ...(Platform.OS === "android"
          ? { presentation: "card" as const }
          : {
              ...FORM_SHEET_PRESENTATION_OPTIONS,
              sheetAllowedDetents: [1],
              sheetGrabberVisible: true,
            }),
      },
    }),
    AddProject: createNativeStackScreen({
      screen: AddProjectSourceRoute,
      linking: "add-project",
      options: {
        title: "Add Project",
      },
    }),
    AddProjectRepository: createNativeStackScreen({
      screen: AddProjectRepositoryRoute,
      linking: "add-project/repository",
    }),
    AddProjectDestination: createNativeStackScreen({
      screen: AddProjectDestinationRoute,
      linking: "add-project/destination",
    }),
    AddProjectLocal: createNativeStackScreen({
      screen: AddProjectLocalRoute,
      linking: "add-project/local",
    }),
    AddProjectNew: createNativeStackScreen({
      screen: AddProjectNewRoute,
      linking: "add-project/new",
    }),
  },
});

// Routes presented as sheets/overlays ON TOP of the workspace. They must not
// influence the adaptive workspace layout: opening Settings over Home should
// not flip the sidebar in or change the active thread.
const WORKSPACE_OVERLAY_ROUTES = new Set([
  "ThreadPullRequests",
  "PullRequestReview",
  "PullRequestInlineComment",
  "Connections",
  "ConnectionsNew",
  "GitBranches",
  "GitCommit",
  "GitConfirm",
  "GitOverview",
  "SideChat",
  "NewTaskSheet",
  "SettingsLegal",
  "SettingsSheet",
  "ThreadReviewComment",
  "ThreadReviewCommits",
  "ThreadReviewFindings",
  "ThreadReviewFindingsFix",
  "ThreadReviewFindingsPost",
  "ProjectReviewSkill",
  "ThreadDevicePreview",
  "ThreadSettingsSheet",
]);

/**
 * Location of the topmost non-overlay route, including its key so thread
 * selection can dismiss sheets without replacing the wrong destination.
 */
function workspaceLocationFromState(state: NavigationState) {
  const routes = state.routes.filter((route) => !WORKSPACE_OVERLAY_ROUTES.has(route.name));
  const effectiveState =
    routes.length > 0 && routes.length !== state.routes.length
      ? ({ ...state, routes, index: routes.length - 1 } as NavigationState)
      : state;
  const path = getPathFromState(effectiveState, navigationPathConfig);
  return {
    pathname: path.startsWith("/") ? path : `/${path}`,
    routeKey: effectiveState.routes[effectiveState.index]?.key,
  };
}

// The drain hook subscribes to the outbox, all thread shells, projects, and
// connection statuses. Hosting it in a null-rendering leaf keeps those
// updates from re-rendering RootStackLayout (and with it every screen) on
// each enqueue, shell change, or reconnect.
function ThreadOutboxDrainWorker() {
  useThreadOutboxDrain();
  return null;
}

function RootStackLayout(props: {
  readonly children: React.ReactNode;
  readonly state: NavigationState;
}) {
  const navigation = useNavigation();
  const { pendingShare } = useIncomingShare();
  const sharePresentationRef = useRef(EMPTY_INCOMING_SHARE_PRESENTATION_STATE);
  // Keyboard commands follow the top route; notification suppression follows
  // the thread beneath overlay sheets.
  const path = getPathFromState(props.state, navigationPathConfig);
  const pathname = path.startsWith("/") ? path : `/${path}`;
  const workspaceLocation = workspaceLocationFromState(props.state);
  useLayoutEffect(() => {
    setAgentNotificationPathname(workspaceLocation.pathname);
  }, [workspaceLocation.pathname]);
  // Registers this phone for notifications from each connected computer.
  useDirectPushRegistration();
  // Launcher app shortcuts track the opened thread; `App.tsx` routes their taps.
  useEffect(() => {
    recordAppShortcutNavigationState(props.state);
  }, [props.state]);
  useEffect(() => {
    const topRouteName = props.state.routes[props.state.index]?.name;
    const transition = transitionIncomingSharePresentation(sharePresentationRef.current, {
      isShareSheetPresented: topRouteName === "NewTaskSheet",
      pendingShareId: pendingShare?.id ?? null,
    });
    sharePresentationRef.current = transition.state;
    if (!transition.shareIdToPresent) {
      return;
    }
    navigation.navigate("NewTaskSheet", {
      screen: "NewTask",
      params: { incomingShareId: transition.shareIdToPresent },
    });
  }, [navigation, pendingShare, props.state]);

  return (
    <HardwareKeyboardCommandProvider pathname={pathname}>
      <ThreadOutboxDrainWorker />
      <ShowcaseCaptureCoordinator pathname={pathname} />
      <ExistingThreadSettingsRouteProvider>
        <AdaptiveWorkspaceLayout
          pathname={workspaceLocation.pathname}
          workspaceRouteKey={workspaceLocation.routeKey}
        >
          {props.children}
          <HardwareKeyboardCommandOverlay />
        </AdaptiveWorkspaceLayout>
      </ExistingThreadSettingsRouteProvider>
    </HardwareKeyboardCommandProvider>
  );
}

function NotFoundScreen() {
  const navigation = useNavigation();
  const screenBgStyle = StyleSheet.flatten(useResolveClassNames("bg-screen"));
  const primaryBgStyle = StyleSheet.flatten(useResolveClassNames("bg-primary"));
  const returnHomeButtonStyle = StyleSheet.flatten([
    {
      borderRadius: 999,
      paddingHorizontal: 20,
      paddingVertical: 14,
    },
    primaryBgStyle,
  ]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        paddingHorizontal: 24,
        paddingVertical: 32,
      }}
      style={[{ flex: 1 }, screenBgStyle]}
    >
      <Text className="text-3xl font-t3-bold text-foreground" selectable>
        Route not found
      </Text>
      <Pressable
        style={returnHomeButtonStyle}
        onPress={() => navigation.dispatch(StackActions.replace("Home"))}
      >
        <Text className="text-base font-t3-bold text-primary-foreground">Return home</Text>
      </Pressable>
    </ScrollView>
  );
}

const RootStackConfig = createNativeStackNavigator({
  initialRouteName: "Home",
  layout: RootStackLayout,
  screenOptions: {
    headerShown: false,
  },
  screens: {
    Home: createNativeStackScreen({
      screen: HomeRouteScreen,
      linking: "",
      options: {
        ...GLASS_HEADER_OPTIONS,
        contentStyle: { backgroundColor: "transparent" },
        headerBackVisible: false,
        ...getCompactBrandHeaderOptions(),
      },
    }),
    PullRequests: createNativeStackScreen({
      screen: PullRequestsRouteScreen,
      linking: "pull-requests",
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    PullRequest: createNativeStackScreen({
      screen: PullRequestRouteScreen,
      linking: {
        path: "pull-requests/:environmentId/:projectId/:repository/:number",
        parse: { number: Number },
      },
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    PullRequestFile: createNativeStackScreen({
      screen: PullRequestFileRouteScreen,
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    PullRequestFiles: createNativeStackScreen({
      screen: PullRequestFilesSheet,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.6, 0.92],
        sheetGrabberVisible: true,
        headerShown: false,
      },
    }),
    PullRequestReviewers: createNativeStackScreen({
      screen: PullRequestReviewersScreen,
      options: {
        ...PULL_REQUEST_HEADER_OPTIONS,
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.75, 0.92],
        sheetGrabberVisible: true,
        headerBackVisible: false,
      },
    }),
    PullRequestDiscussion: createNativeStackScreen({
      screen: PullRequestDiscussionScreen,
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    PullRequestInlineComment: createNativeStackScreen({
      screen: PullRequestInlineCommentScreen,
      options: {
        ...(Platform.OS === "android"
          ? { presentation: "fullScreenModal" as const }
          : FORM_SHEET_PRESENTATION_OPTIONS),
        sheetAllowedDetents: Platform.OS === "android" ? undefined : [0.75, 0.92],
        sheetGrabberVisible: Platform.OS !== "android",
        headerShown: false,
      },
    }),
    PullRequestReview: createNativeStackScreen({
      screen: PullRequestReviewSheet,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.75, 0.92],
        sheetGrabberVisible: true,
        headerShown: false,
      },
    }),
    // Upstream's pull request, issue and workflow pages, reached from ViewCode's PR browser.
    PullRequestGuideStop: createNativeStackScreen({
      screen: PullRequestGuideStopScreen,
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    PullRequestLabels: createNativeStackScreen({
      screen: PullRequestLabelsScreen,
      options: SEARCH_SHEET_OPTIONS,
    }),
    PullRequestFilterSearch: createNativeStackScreen({
      screen: PullRequestFilterSearchScreen,
      options: SEARCH_SHEET_OPTIONS,
    }),
    PullRequestEdit: createNativeStackScreen({
      screen: PullRequestEditScreen,
      options: EDIT_SHEET_OPTIONS,
    }),
    Issue: createNativeStackScreen({
      screen: IssueRouteScreen,
      linking: "issues/:environmentId/:projectId/:tracker/:scope/:issueKey",
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    IssueEdit: createNativeStackScreen({
      screen: IssueEditScreen,
      options: EDIT_SHEET_OPTIONS,
    }),
    IssueLabels: createNativeStackScreen({
      screen: IssueLabelsScreen,
      options: SEARCH_SHEET_OPTIONS,
    }),
    IssueAssignees: createNativeStackScreen({
      screen: IssueAssigneesScreen,
      options: SEARCH_SHEET_OPTIONS,
    }),
    IssueFilterSearch: createNativeStackScreen({
      screen: IssueFilterSearchScreen,
      options: SEARCH_SHEET_OPTIONS,
    }),
    WorkflowRun: createNativeStackScreen({
      screen: WorkflowRunRouteScreen,
      linking: { path: "workflows/:environmentId/:runId" },
      options: PULL_REQUEST_HEADER_OPTIONS,
    }),
    WorkflowStep: createNativeStackScreen({
      screen: WorkflowStepSheet,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.6, 0.92],
        sheetGrabberVisible: true,
        headerShown: false,
      },
    }),
    LinkedThread: createNativeStackScreen({
      screen: LinkedThreadSheet,
      options: {
        ...(Platform.OS === "android"
          ? { presentation: "fullScreenModal" as const }
          : FORM_SHEET_PRESENTATION_OPTIONS),
        sheetAllowedDetents: Platform.OS === "android" ? undefined : [0.92],
        sheetGrabberVisible: Platform.OS !== "android",
        headerShown: false,
      },
    }),
    Thread: createNativeStackScreen({
      screen: ThreadRouteScreen,
      linking: THREAD_LINKING_PREFIX,
      options: GLASS_HEADER_OPTIONS,
    }),
    ThreadTerminal: createNativeStackScreen({
      screen: ThreadTerminalRouteScreen,
      linking: `${THREAD_LINKING_PREFIX}/terminal`,
      options: SOLID_HEADER_OPTIONS,
    }),
    ThreadDevicePreview: createNativeStackScreen({
      screen: DevicePreviewRouteScreen,
      linking: `${THREAD_LINKING_PREFIX}/devices`,
      options: {
        presentation: "fullScreenModal",
        headerShown: false,
        gestureEnabled: false,
        autoHideHomeIndicator: true,
        navigationBarHidden: true,
      },
    }),
    ThreadReview: createNativeStackScreen({
      screen: ReviewSheet,
      linking: `${THREAD_LINKING_PREFIX}/review`,
      options: SOLID_HEADER_OPTIONS,
    }),
    ThreadReviewComment: createNativeStackScreen({
      screen: ReviewCommentComposerSheet,
      linking: `${THREAD_LINKING_PREFIX}/review-comment`,
      options: {
        // Android cannot host the keyboard-driven comment composer inside a
        // formSheet; use a full-screen modal there instead.
        ...(Platform.OS === "android"
          ? { presentation: "fullScreenModal" as const }
          : FORM_SHEET_PRESENTATION_OPTIONS),
        sheetAllowedDetents: Platform.OS === "android" ? undefined : [0.55, 0.92],
        sheetGrabberVisible: Platform.OS !== "android",
      },
    }),
    // "A commit…" from the Review changes screen's agent review: hands the pick back to it.
    ThreadReviewCommits: createNativeStackScreen({
      screen: ReviewCommitSheet,
      linking: `${THREAD_LINKING_PREFIX}/review/commits`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.6, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    // An overlay over whichever thread opened it (the review's own, or a thread on the same pull
    // request), so the workspace keeps that thread selected beneath it.
    ThreadReviewFindings: createNativeStackScreen({
      screen: ReviewFindingsRouteScreen,
      linking: `${THREAD_LINKING_PREFIX}/review-findings`,
      options: SOLID_HEADER_OPTIONS,
    }),
    ThreadReviewFindingsFix: createNativeStackScreen({
      screen: ReviewFixSheet,
      linking: `${THREAD_LINKING_PREFIX}/review-findings/fix`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.6, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    ThreadReviewFindingsPost: createNativeStackScreen({
      screen: ReviewPostSheet,
      linking: `${THREAD_LINKING_PREFIX}/review-findings/post`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.7, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    // Opened over the findings or over Settings, so like them it leaves the workspace beneath
    // as it is.
    ProjectReviewSkill: createNativeStackScreen({
      screen: ProjectReviewSkillRouteScreen,
      linking: "review-skill/:environmentId/:projectId",
      options: { title: "Review skill" },
    }),
    ThreadFiles: createNativeStackScreen({
      screen: ThreadFilesTreeScreen,
      linking: `${THREAD_LINKING_PREFIX}/files`,
      options: {
        ...GLASS_HEADER_OPTIONS,
        title: "Files",
      },
    }),
    ThreadFile: createNativeStackScreen({
      screen: ThreadFileScreen,
      linking: `${THREAD_LINKING_PREFIX}/files/:path*`,
      options: SOLID_HEADER_OPTIONS,
    }),
    ThreadAttachment: createNativeStackScreen({
      screen: AttachmentFileScreen,
      linking: `${THREAD_LINKING_PREFIX}/attachments/:attachmentId`,
      options: SOLID_HEADER_OPTIONS,
    }),
    // Deliberately the one root route with no `linking:` path. The route
    // carries zero params: its content is a session object (staged model,
    // provider groups, and live update callbacks) that the active
    // ThreadComposer presents into ExistingThreadSettingsRouteProvider before
    // pushing this screen — state no URL can reconstruct. Reached without a
    // presented session the screen navigates straight back, so a path would
    // only produce a flash-and-dismiss link. Deep links to a thread land on
    // `threads/:environmentId/:threadId`, where this sheet is one tap away.
    ThreadSettingsSheet: createNativeStackScreen({
      screen: ExistingThreadSettingsRouteScreen,
      options: {
        gestureEnabled: true,
        headerShown: false,
        ...(Platform.OS === "android"
          ? { presentation: "card" as const }
          : {
              ...FORM_SHEET_PRESENTATION_OPTIONS,
              sheetAllowedDetents: [1],
              sheetGrabberVisible: true,
            }),
      },
    }),
    SideChat: createNativeStackScreen({
      screen: SideChatSheet,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        headerShown: false,
        // One tall detent: sheets lay content out at their largest detent, so a
        // shorter first stop would hide the composer pinned to the bottom.
        sheetAllowedDetents: [0.92],
        sheetCornerRadius: 24,
        sheetGrabberVisible: true,
      },
    }),
    GitOverview: createNativeStackScreen({
      screen: GitOverviewSheet,
      linking: `${THREAD_LINKING_PREFIX}/git`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.55, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    ThreadPullRequests: createNativeStackScreen({
      screen: ThreadPullRequestsSheet,
      linking: `${THREAD_LINKING_PREFIX}/pull-requests`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.55, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    // The move sheet: opened by a failed move's "Try again" and Home's busy-computer notice.
    ThreadHandoff: createNativeStackScreen({
      screen: ThreadHandoffSheet,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.55, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    GitCommit: createNativeStackScreen({
      screen: GitCommitSheet,
      linking: `${THREAD_LINKING_PREFIX}/git/commit`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.55, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    GitBranches: createNativeStackScreen({
      screen: GitBranchesSheet,
      linking: `${THREAD_LINKING_PREFIX}/git/branches`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.55, 0.92],
        sheetGrabberVisible: true,
      },
    }),
    GitConfirm: createNativeStackScreen({
      screen: GitConfirmSheet,
      linking: `${THREAD_LINKING_PREFIX}/git-confirm`,
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        sheetAllowedDetents: [0.45, 0.7],
        sheetGrabberVisible: true,
      },
    }),
    SettingsSheet: createNativeStackScreen({
      screen: SettingsSheetStack,
      linking: "settings",
      options: {
        gestureEnabled: true,
        headerShown: false,
      },
    }),
    SettingsLegal: createNativeStackScreen({
      screen: SettingsLegalRouteScreen,
      linking: "settings/legal",
      options: {
        ...LEGAL_DOCUMENT_HEADER_OPTIONS,
        title: "Legal",
      },
    }),
    Connections: createNativeStackScreen({
      screen: ConnectionsRouteScreen,
      linking: "connections",
      options: {
        title: "Environments",
        // Android: full page; the screen renders its own AndroidScreenHeader,
        // so the native bar stays hidden. iOS keeps the sheet.
        ...(Platform.OS === "android"
          ? { presentation: "card" as const, headerShown: false }
          : {
              ...FORM_SHEET_PRESENTATION_OPTIONS,
              sheetAllowedDetents: [0.55, 0.7],
              sheetGrabberVisible: true,
            }),
      },
    }),
    ImportSessions: createNativeStackScreen({
      screen: ImportSessionsRouteScreen,
      linking: "import-sessions/:environmentId/:projectId",
      options: { title: "Import past sessions" },
    }),
    ConnectionsNew: createNativeStackScreen({
      screen: ConnectionsNewRouteScreen,
      linking: "connections/new",
      options: {
        ...FORM_SHEET_PRESENTATION_OPTIONS,
        // Tall enough for the Scan QR button and the manual fields below it.
        sheetAllowedDetents: [0.92],
        sheetGrabberVisible: true,
      },
    }),
    NewTaskSheet: createNativeStackScreen({
      screen: NewTaskSheetStack,
      linking: "new",
      // The whole new-task flow (choose project → draft → add project) shares
      // draft state via NewTaskFlowProvider. The expo-router era mounted it in
      // app/new/_layout.tsx; this layout wrapper is the native-stack equivalent.
      // A screen's layout replaces the navigator's screenLayout.
      layout: ({ children, route }) => (
        <GuardedScreenLayout route={route}>
          <NewTaskFlowProvider>
            <View className="flex-1 bg-sheet-solid">{children}</View>
          </NewTaskFlowProvider>
        </GuardedScreenLayout>
      ),
      options: {
        gestureEnabled: true,
        headerShown: false,
      },
    }),
    NotFound: createNativeStackScreen({
      screen: NotFoundScreen,
      linking: "*",
    }),
  },
});

function GuardedScreenLayout(props: {
  readonly children: ReactNode;
  readonly route: { readonly name: string; readonly params?: object | undefined };
}) {
  return (
    <RenderErrorBoundary
      resetKeys={[props.route.params]}
      renderFallback={(fallback) => (
        <ScreenRenderFallback {...fallback} routeName={props.route.name} />
      )}
    >
      {props.children}
    </RenderErrorBoundary>
  );
}

function ScreenRenderFallback(props: RenderFailureProps & { readonly routeName: string }) {
  const navigation = useNavigation();
  const exit = navigation.canGoBack()
    ? { label: "Go back", onPress: () => navigation.goBack() }
    : props.routeName === "Home"
      ? { label: "Open settings", onPress: () => navigation.navigate("SettingsSheet") }
      : { label: "Return home", onPress: () => navigation.dispatch(StackActions.replace("Home")) };

  return <RenderFailureView {...props} exit={exit} />;
}

export const RootStack = RootStackConfig.with(function AdaptiveRootStack({ Navigator }) {
  const { width, height } = useWindowDimensions();
  const usesWorkspaceFlowScreens =
    Platform.OS === "android" || deriveLayout({ width, height }).usesSplitView;

  return (
    <Navigator
      screenLayout={GuardedScreenLayout}
      screenOptions={({ route }) => {
        if (route.name !== "SettingsSheet" && route.name !== "NewTaskSheet") {
          return {};
        }

        // Follow the workspace viewport as it resizes; compact iOS keeps sheets.
        return usesWorkspaceFlowScreens
          ? { presentation: "card" }
          : {
              ...FORM_SHEET_PRESENTATION_OPTIONS,
              sheetAllowedDetents: [0.92],
              sheetGrabberVisible: true,
            };
      }}
    />
  );
});

type RootStackType = typeof RootStack;

const navigationPathConfig = {
  screens: createPathConfigForStaticNavigation(RootStack) ?? {},
};

/**
 * Upstream's Settings pages sit on its root stack and open each other with
 * `navigation.navigate("Settings…")`. The same call works between pages of ViewCode's Settings
 * sheet, so their names join the root list. From outside the sheet it reaches nothing: use
 * `openSettingsPage` there (`settingsNavigation.viewcode.test.ts` checks it).
 */
type RootNavigatorType = Omit<RootStackType, "config"> & {
  readonly config: Omit<RootStackType["config"], "groups"> & {
    readonly groups: {
      readonly settings: { readonly screens: (typeof SettingsContentStack)["config"]["screens"] };
    };
  };
};

declare module "@react-navigation/native" {
  interface RootNavigator extends RootNavigatorType {}
}

/** The pages of ViewCode's Settings sheet; see `openSettingsPage`. */
export type SettingsContentParamList = StaticParamList<typeof SettingsContentStack>;
