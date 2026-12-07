import * as Linking from "expo-linking";
import * as SplashScreen from "expo-splash-screen";
import { requireNativeModule } from "expo";
import { useLocale } from "gt-react-native";
import { useEffect, useRef } from "react";
import { Platform, StatusBar } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  CommonActions,
  createPathConfigForStaticNavigation,
  createStaticNavigation,
  getActionFromState,
  getStateFromPath,
} from "@react-navigation/native";

import { RegistryContext } from "@effect/atom-react";
import { ThreadArrangementHost } from "./features/threads/ThreadArrangementSheet";
import { ConfirmDialogHost } from "./components/ConfirmDialogHost";
import * as Dialog from "./components/ui/Dialog";
import { prepareNativeShowcaseCapture } from "./features/showcase/nativeShowcaseScene";
import { IncomingShareProvider } from "./features/sharing/IncomingShareProvider";
import { installAgentNotificationNavigation } from "./features/agent-awareness/notificationNavigation";
import {
  installAppShortcuts,
  republishAppShortcuts,
} from "./features/shortcuts/appShortcutsRuntime";
import { installPermissionUpdateNotice } from "./features/connection/permissionUpdateNotice";
import { installAppUpdateChecks } from "./features/updates/app-updates";
import {
  AppearancePreferencesProvider,
  installAppearanceRuntime,
  useAppearancePreferences,
} from "./features/settings/appearance/AppearancePreferencesProvider";
import { RootStack } from "./Stack";
import { I18nProvider } from "./i18n/I18nProvider";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { appAtomRegistry } from "./state/atom-registry";
import { environmentCatalog } from "./connection/catalog";
import { subscribeComposerDraftModelReconciliation } from "./state/use-composer-drafts";
import { environmentShell } from "./state/shell";
import { environmentThreadShells, threadEnvironment } from "./state/threads";
import { installComposerAttachmentUploads } from "./state/composer-attachment-uploads";
import { OverlayPortalHost } from "./components/OverlayPortal";
import { OverlayPortalHost as UiOverlayPortalHost } from "./components/ui/OverlayPortal";
import { shouldHandleAppLink } from "./lib/appLinking";
import {
  disposeOnFoundationReplace,
  type FoundationHotModule,
} from "./lib/foundation-fast-refresh";
import {
  attachRootNavigation,
  flushRootNavigationQueue,
  linkToRootPath,
  rootNavigationRef,
} from "./lib/rootNavigation";
import { useMobileNavigationTheme } from "./lib/useMobileNavigationTheme";
import { installUiRuntimeMemoryWarningGc } from "./lib/useUiRuntimeMemoryWarningGc";
import { SubscriptionUsageCoordinator } from "./widgets/SubscriptionUsageCoordinator";
import { installSubscriptionUsageRefresh } from "./widgets/useSubscriptionUsage";
import { GlobalVoiceInputControl } from "./features/voice-input/GlobalVoiceInputControl";
import {
  resolveVoiceInputThreadReturn,
  type VoiceInputThread,
} from "./features/voice-input/voiceInputReturn";
import { NativeLayoutMetricsProvider } from "./native/native-layout-metrics";
import { ProjectChipIconRasterizer } from "./native/ProjectChipIconImages";

import "../global.css";

if (process.env.EXPO_PUBLIC_SHOWCASE === "1") {
  prepareNativeShowcaseCapture();
}

void SplashScreen.preventAutoHideAsync().catch(() => {
  // The native module can be unavailable in non-native test environments.
});

const linkingConfig = {
  initialRouteName: "Home",
  screens: createPathConfigForStaticNavigation(RootStack, { initialRouteName: "Home" }) ?? {},
} as const;

const appLinking = {
  // ViewCode registers only its own schemes; the t3code ones stay so links
  // built with the stock scheme (widgets target this package explicitly)
  // still route. ViewCode has no hosted app, so no https prefix.
  prefixes: [
    Linking.createURL("/"),
    "viewcode://",
    "viewcode-dev://",
    "viewcode-preview://",
    "t3code://",
    "t3code-dev://",
    "t3code-preview://",
  ],
  // Keep the compact thread list available beneath a directly opened thread.
  config: { initialRouteName: "Home" },
  // ViewCode mobile has no T3 Connect, so cloud links are never ours.
  filter: (url: string) => shouldHandleAppLink(url, false),
};

const Navigation = createStaticNavigation(RootStack);

/** `useLinkTo` for app-lifetime services (notification taps, quick actions) outside the navigator. */
function linkToAppPath(href: string): void {
  linkToRootPath(href, (path) => {
    const state = getStateFromPath(path, linkingConfig);
    if (!state) throw new Error(`Failed to parse the href to a navigation state (${path}).`);
    return getActionFromState(state, linkingConfig) ?? CommonActions.reset(state);
  });
}

// The dictation edge pill returns to the thread that is listening, wherever the user went since.
function openDictationThread(thread: VoiceInputThread): void {
  if (!rootNavigationRef.isReady()) return;
  const action = resolveVoiceInputThreadReturn(rootNavigationRef.getRootState(), thread);
  if (action) rootNavigationRef.dispatch(action);
}

declare const module: { readonly hot?: FoundationHotModule } | undefined;

// The queued-message drain is ViewCode's `useThreadOutboxDrain`, mounted in `Stack.tsx`.
// Upstream's `installThreadOutboxDelivery` must not run beside it, or queued messages send twice.
const appServiceDisposers = [
  // Building the connection runtime connects every saved environment; starting here lets the
  // handshakes overlap the first render instead of following it.
  appAtomRegistry.mount(environmentCatalog.catalogValueAtom),
  installUiRuntimeMemoryWarningGc(),
  subscribeComposerDraftModelReconciliation({
    registry: appAtomRegistry,
    threadShellAtom: environmentThreadShells.threadShellAtom,
    threadRefsAtom: environmentThreadShells.threadRefsAtom,
    shellStateAtom: environmentShell.stateAtom,
    pendingThreadIdsAtom: threadEnvironment.pendingThreadIdsAtom,
  }),
  installAppearanceRuntime(),
  installSubscriptionUsageRefresh(),
  installPermissionUpdateNotice(),
  installComposerAttachmentUploads(),
  installAgentNotificationNavigation(linkToAppPath),
  installAppShortcuts(linkToAppPath),
  installAppUpdateChecks(),
];
disposeOnFoundationReplace(typeof module === "undefined" ? undefined : module.hot, () => {
  for (const dispose of appServiceDisposers) dispose();
});

function SplashScreenCoordinator() {
  const { isReady } = useAppearancePreferences();

  useEffect(() => {
    if (isReady) void SplashScreen.hide();
  }, [isReady]);

  return null;
}

function QuickActionsLanguage() {
  const locale = useLocale();
  // Shortcuts published before the catalog loaded are English.
  const publishedLocale = useRef(DEFAULT_LOCALE);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the launcher keeps quick action titles from the last publish, so a language switch republishes them
  useEffect(() => {
    if (Platform.OS !== "android" || publishedLocale.current === locale) return;
    publishedLocale.current = locale;
    republishAppShortcuts();
  }, [locale]);
  return null;
}

export default function App() {
  return (
    <RegistryContext.Provider value={appAtomRegistry}>
      <AppearancePreferencesProvider>
        <I18nProvider>
          <AppContent />
        </I18nProvider>
      </AppearancePreferencesProvider>
    </RegistryContext.Provider>
  );
}

function AppContent() {
  const { themeAppearance } = useAppearancePreferences();
  const navigationTheme = useMobileNavigationTheme();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- matches the Android navigation bar to the app theme, as StatusBar does for the status bar
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void requireNativeModule<{ setNavigationBarStyle(light: boolean): Promise<void> }>(
      "T3NativeControls",
    ).setNavigationBarStyle(themeAppearance === "light");
  }, [themeAppearance]);

  return (
    <>
      <SplashScreenCoordinator />
      <SubscriptionUsageCoordinator />
      <QuickActionsLanguage />
      <GestureHandlerRootView className="flex-1">
        <KeyboardProvider statusBarTranslucent>
          <SafeAreaProvider>
            <StatusBar barStyle={themeAppearance === "dark" ? "light-content" : "dark-content"} />
            {/* The navigation theme drives the NATIVE header appearance: native-stack
              forwards `dark` as the nav bar's overrideUserInterfaceStyle. Without
              this, React Navigation defaults to its light theme and every native
              header (glass buttons, title, materials) is forced light even when
              the system is in dark mode. */}
            <GlobalVoiceInputControl onOpenThread={openDictationThread}>
              <NativeLayoutMetricsProvider>
                <IncomingShareProvider>
                  <Navigation
                    ref={attachRootNavigation}
                    linking={appLinking}
                    onReady={flushRootNavigationQueue}
                    theme={navigationTheme}
                  />
                </IncomingShareProvider>
                <ConfirmDialogHost />
                <Dialog.Host />
                <ThreadArrangementHost />
                <ProjectChipIconRasterizer />
              </NativeLayoutMetricsProvider>
            </GlobalVoiceInputControl>
            {/* Anchored-menu overlays render here — in-window, so the
              keyboard stays up while a dropdown is open. */}
            <OverlayPortalHost />
            <UiOverlayPortalHost />
          </SafeAreaProvider>
        </KeyboardProvider>
      </GestureHandlerRootView>
    </>
  );
}
