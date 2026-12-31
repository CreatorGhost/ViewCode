import "./browserPolyfills";
import "./i18n/initializeI18n";
import React from "react";
import ReactDOM from "react-dom/client";

import "@fontsource-variable/inter";
import "./index.css";
import "./viewcode-theme.css";

import { trackKeyboardLayout } from "@t3tools/shared/keyboardLayout";
import { hasCloudPublicConfig, resolveCloudPublicConfig } from "./cloud/publicConfig";
import { isElectron } from "./env";
import { startAppServices } from "./appInit";
import { AppRoot } from "./AppRoot";
import { preloadConnectOnboardingDialog } from "./components/cloud/ConnectOnboardingDialogHost";
import { whenLocaleReady } from "./i18n/runtime";
import { chunkLoadState } from "./lib/chunkReloadGuard";
import { syncDocumentMacosWindowControls } from "./lib/windowControlsOverlay";
import { installDesktopBackendWebSocket } from "./lib/desktopBackendWebSocket";
import { stackedThreadToast, toastManager } from "./components/ui/toast";
import {
  migrateToTealLook,
  migrateToViewCodeLook,
  undoViewCodeLookMigration,
} from "./viewcodeLookMigration";

// Before any connection opens: the desktop's local backend may be reachable
// only through the main process.
installDesktopBackendWebSocket();

// Profiles from earlier builds move to ViewCode's own look once, before the
// theme is read; the toast below offers Undo.
let switchedToViewCodeLook = false;
try {
  switchedToViewCodeLook = migrateToViewCodeLook(window.localStorage);
  if (migrateToTealLook(window.localStorage)) switchedToViewCodeLook = true;
} catch {
  // Storage unavailable: keep whatever theme resolves.
}

const stopTrackingKeyboardLayout = trackKeyboardLayout();
import.meta.hot?.dispose(stopTrackingKeyboardLayout);

const router = startAppServices();

if (isElectron) {
  syncDocumentMacosWindowControls(navigator.platform, window.desktopBridge ?? null);
}

const cloudConfig = resolveCloudPublicConfig();
const { clerkPublishableKey } = cloudConfig;

const app = <AppRoot router={router} />;

// Split by runtime to keep Clerk out of local startup and clerk-js out of browser builds.
const managedAuthShellModule = hasCloudPublicConfig(cloudConfig)
  ? isElectron
    ? import("./components/clerk/ElectronManagedAuthShell")
    : import("./components/clerk/BrowserManagedAuthShell")
  : null;

const initialRouteLoad = router.load();
if (isElectron) {
  // Preload the /_chat route chunk while Electron's root auth check waits on the local server.
  const chatRoute = router.routesById["/_chat"];
  const { matchedRoutes } = router.getMatchedRoutes(router.state.location.pathname);
  if (matchedRoutes.includes(chatRoute)) {
    void router.loadRouteChunk(chatRoute)?.catch(() => undefined);
  }
}

export const startup = Promise.all([
  managedAuthShellModule?.then((module) => module.default) ?? null,
  hasCloudPublicConfig(cloudConfig)
    ? preloadConnectOnboardingDialog().catch(() => undefined)
    : null,
  // Chained so settings have usually hydrated; English resolves without a chunk load.
  initialRouteLoad.then(whenLocaleReady),
])
  .then(([ManagedAuthShell]) => {
    // Route chunk failures resolve router.load() and surface later through the error boundary.
    if (chunkLoadState.reloadScheduled) return;
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        {ManagedAuthShell && clerkPublishableKey ? (
          <ManagedAuthShell publishableKey={clerkPublishableKey}>{app}</ManagedAuthShell>
        ) : (
          app
        )}
      </React.StrictMode>,
    );
  })
  .catch((error: unknown) => {
    if (chunkLoadState.reloadScheduled) return;
    throw error;
  });

if (switchedToViewCodeLook) {
  // After the first paint, once the toast viewport has mounted.
  void startup.then(() => setTimeout(showViewCodeLookToast, 1500));
}

function showViewCodeLookToast() {
  toastManager.add(
    stackedThreadToast({
      type: "info",
      title: "ViewCode has a new look",
      description:
        "Switched to the ViewCode teal theme with the glass window. Change it any time in Settings → Appearance.",
      timeout: 20000,
      actionProps: {
        children: "Undo",
        onClick: () => {
          undoViewCodeLookMigration(window.localStorage);
          window.location.reload();
        },
      },
      data: { hideCopyButton: true },
    }),
  );
}
