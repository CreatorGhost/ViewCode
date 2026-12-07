import { requireOptionalNativeModule } from "expo";
import { tryOpenExternalUrl } from "../lib/openExternalUrl";
import {
  subscriptionUsageDeadlines,
  type SubscriptionUsageSnapshot,
} from "./subscriptionUsageSnapshot";

let tapUrl: string | undefined;
let listening = false;

export async function publishSubscriptionUsage(snapshot: SubscriptionUsageSnapshot) {
  if (!requireOptionalNativeModule("ExpoWidgets")) return;
  const [{ default: widget }, { addUserInteractionListener }] = await Promise.all([
    import("./SubscriptionUsage"),
    import("expo-widgets"),
  ]);
  tapUrl = snapshot.url;
  if (!listening) {
    // expo-widgets lacks Android widgetURL. Button events need a live JS runtime to open the app.
    listening = true;
    addUserInteractionListener((event) => {
      if (event.source === "SubscriptionUsage" && tapUrl) void tryOpenExternalUrl(tapUrl);
    });
  }
  widget.updateSnapshot(snapshot);
  // Android has no timeline; an alarm re-renders the stored snapshot at each
  // refill so a window that has reset shows full while the app is closed.
  requireOptionalNativeModule<{ schedule: (name: string, deadlines: number[]) => void }>(
    "T3WidgetExpiry",
  )?.schedule("SubscriptionUsage", subscriptionUsageDeadlines(snapshot, Date.now()));
}
