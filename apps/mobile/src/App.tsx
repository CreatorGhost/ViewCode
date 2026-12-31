import * as Linking from "expo-linking";
import * as SplashScreen from "expo-splash-screen";
import { requireNativeModule } from "expo";
import { useLocale } from "gt-react-native";
import { useEffect, useRef } from "react";
import { AppState, Platform, processColor, StatusBar } from "react-native";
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
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { subscribeMovedThreadDrafts } from "@t3tools/client-runtime/state/peerLinks";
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
import {
  moveComposerDraftContent,
  subscribeComposerDraftModelReconciliation,
  unsentComposerDraftKeysAtom,
} from "./state/use-composer-drafts";
import { environmentShell } from "./state/shell";
import {
  appOpenedAtAtom,
  environmentThreadShells,
  foregroundReturnsAtom,
  installIdleThreadPages,
  threadEnvironment,
} from "./state/threads";
import { installComposerAttachmentUploads } from "./state/composer-attachment-uploads";
import { OverlayPortalHost } from "./components/OverlayPortal";
import { OverlayPortalHost as UiOverlayPortalHost } from "./components/ui/OverlayPortal";
import { shouldHandleAppLink } from "./lib/appLinking";
import { markLaunchSettled } from "./lib/launchSettled";
import {
  disposeOnFoundationReplace,
  type FoundationHotModule,
} from "./lib/foundation-fast-refresh";
import {
  attachRootNavigation,
  flushRootNavigationQueue,
  linkToRootPath,
} from "./lib/rootNavigation";
import { useMobileNavigationTheme } from "./lib/useMobileNavigationTheme";
import { installUiRuntimeMemoryWarningGc } from "./lib/useUiRuntimeMemoryWarningGc";
import { SubscriptionUsageCoordinator } from "./widgets/SubscriptionUsageCoordinator";
import { installSubscriptionUsageRefresh } from "./widgets/useSubscriptionUsage";
import { GlobalVoiceInputControl } from "./features/voice-input/GlobalVoiceInputControl";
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

declare const module: { readonly hot?: FoundationHotModule } | undefined;

/** Counts returns from the background, not Control Center or the app switcher. */
function installForegroundReturns(): () => void {
  let backgrounded = AppState.currentState === "background";
  appAtomRegistry.set(appOpenedAtAtom, backgrounded ? null : 0);
  const subscription = AppState.addEventListener("change", (state) => {
    appAtomRegistry.update(appOpenedAtAtom, (openedAt) =>
      state === "background" ? null : (openedAt ?? Date.now()),
    );
    if (state === "background") backgrounded = true;
    if (state !== "active" || !backgrounded) return;
    backgrounded = false;
    appAtomRegistry.update(foregroundReturnsAtom, (count) => count + 1);
  });
  return () => subscription.remove();
}

// The queued-message drain is ViewCode's `useThreadOutboxDrain`, mounted in `Stack.tsx`.
// Upstream's `installThreadOutboxDelivery` must not run beside it, or queued messages send twice.
const appServiceDisposers = [
  // Building the connection runtime connects every saved environment; starting here lets the
  // handshakes overlap the first render instead of following it.
  appAtomRegistry.mount(environmentCatalog.catalogValueAtom),
  installUiRuntimeMemoryWarningGc(),
  installForegroundReturns(),
  subscribeComposerDraftModelReconciliation({
    registry: appAtomRegistry,
    threadShellAtom: environmentThreadShells.threadShellAtom,
    threadRefsAtom: environmentThreadShells.threadRefsAtom,
    shellStateAtom: environmentShell.stateAtom,
    pendingThreadIdsAtom: threadEnvironment.pendingThreadIdsAtom,
  }),
  subscribeMovedThreadDrafts({
    registry: appAtomRegistry,
    draftKeysAtom: unsentComposerDraftKeysAtom,
    threadShellAtom: environmentThreadShells.quietThreadShellAtom,
    threadRefsAtom: environmentThreadShells.threadRefsAtom,
    catalogValueAtom: environmentCatalog.catalogValueAtom,
    move: (from, to) => moveComposerDraftContent(scopedThreadKey(from), scopedThreadKey(to)),
  }),
  installAppearanceRuntime(),
  installSubscriptionUsageRefresh(),
  installPermissionUpdateNotice(),
  installIdleThreadPages(),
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
    if (!isReady) return;
    void SplashScreen.hide();
    // Voice input and other startup work wait for this; give the first frame a chance to paint.
    requestAnimationFrame(() => requestAnimationFrame(markLaunchSettled));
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
  const { themeAppearance, themeMode, isReady } = useAppearancePreferences();
  const navigationTheme = useMobileNavigationTheme();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Android draws the next launch splash before JS can restore the saved theme.
  useEffect(() => {
    if (Platform.OS !== "android" || !isReady) return;
    void requireNativeModule<{ setApplicationNightMode(mode: string): Promise<void> }>(
      "T3NativeControls",
    ).setApplicationNightMode(themeMode);
  }, [isReady, themeMode]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- matches the Android navigation bar to the app theme, as StatusBar does for the status bar
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const backgroundColor = processColor(navigationTheme.colors.background);
    void requireNativeModule<{
      setNavigationBarStyle(light: boolean, backgroundColor: number | null): Promise<void>;
    }>("T3NativeControls").setNavigationBarStyle(
      themeAppearance === "light",
      typeof backgroundColor === "number" ? backgroundColor : null,
    );
  }, [navigationTheme.colors.background, themeAppearance]);

  return (
    <>
      <SplashScreenCoordinator />
      <SubscriptionUsageCoordinator />
      <QuickActionsLanguage />
      <GestureHandlerRootView
        className="flex-1"
        style={
          Platform.OS === "android"
            ? { flex: 1, backgroundColor: navigationTheme.colors.background }
            : undefined
        }
      >
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
          <SafeAreaProvider>
            <StatusBar barStyle={themeAppearance === "dark" ? "light-content" : "dark-content"} />
            {/* The navigation theme drives the NATIVE header appearance: native-stack
              forwards `dark` as the nav bar's overrideUserInterfaceStyle. Without
              this, React Navigation defaults to its light theme and every native
              header (glass buttons, title, materials) is forced light even when
              the system is in dark mode. */}
            <GlobalVoiceInputControl>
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
