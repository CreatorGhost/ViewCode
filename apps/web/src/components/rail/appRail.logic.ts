import { isSideChatThread } from "@t3tools/client-runtime/state/sidechat";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { threadOwnNeed } from "@t3tools/shared/threadNeedsYou";
import { CURSOR_KEYCHAIN_USAGE_OFF_MESSAGE } from "@t3tools/shared/usageLimits";

import type { ProviderInstanceEntry } from "../../providerInstances";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { planUsageWindow } from "../chat/composerUsageLimits.logic";
import { resolveSidebarThreadStatus } from "../Sidebar.logic";

import {
  railRingTone,
  railRingTracks,
  type RailRingTone,
  type RailRingTrack,
} from "@t3tools/shared/usagePace";

export { railRingTone, railRingTracks } from "@t3tools/shared/usagePace";
export type { RailRingTone, RailRingTrack } from "@t3tools/shared/usagePace";

export type RailUsageRing = {
  entry: ProviderInstanceEntry;
  /**
   * The most constrained window: the button's label and the single-ring fallback. Null on an
   * idle ring, whose account reads limits but has no window active yet (before the first turn).
   */
  window: ServerProviderUsageWindow | null;
  remainingPercent: number;
  tone: RailRingTone;
  /** What the ring draws, outermost first: weekly outside, the session window inside (as Synara does). Empty when idle. */
  tracks: ReadonlyArray<RailRingTrack>;
  /**
   * Why usage is not read, drawn as a dimmed ring: a Mac's Cursor account waiting for the Keychain
   * opt-in, an account whose usage access is not allowed, or an Antigravity read that gave a reason.
   */
  usageOff?: "keychain" | "access" | "unavailable";
};

/** The window closest to exhaustion; the ring warns about whichever limit hits first. */
function mostConstrainedWindow(entry: ProviderInstanceEntry): ServerProviderUsageWindow | null {
  const limits = entry.snapshot.usageLimits;
  const headline = planUsageWindow(limits, entry.driverKind);
  if (!headline || !limits) return null;
  const candidates =
    entry.driverKind === "claudeAgent"
      ? limits.windows.filter((window) => window.id === "five_hour" || window.id === "seven_day")
      : limits.windows;
  return candidates.reduce<ServerProviderUsageWindow>(
    (worst, window) => (window.usedPercent > worst.usedPercent ? window : worst),
    headline,
  );
}

function usageOffReason(entry: ProviderInstanceEntry): RailUsageRing["usageOff"] {
  const limits = entry.snapshot.usageLimits;
  if (limits?.needsUsageAccess) return "access";
  const message = limits?.unavailable?.message;
  if (message === CURSOR_KEYCHAIN_USAGE_OFF_MESSAGE) return "keychain";
  return message && entry.driverKind === "antigravity" ? "unavailable" : undefined;
}

/**
 * One ring per enabled, reachable account that reports usage limits. An account whose
 * limits read fine but have no window yet gets an idle ring, so the rail is not blank
 * until the first message. An account `usageOffReason` explains gets an "off" ring, so it does
 * not vanish unexplained. No subscription limits, any other failed probe, or a provider that
 * reports none gets no ring.
 */
export function buildRailUsageRings(
  entries: ReadonlyArray<ProviderInstanceEntry>,
): ReadonlyArray<RailUsageRing> {
  return entries
    .filter((entry) => entry.enabled && entry.isAvailable && entry.installed)
    .flatMap<RailUsageRing>((entry) => {
      const window = mostConstrainedWindow(entry);
      if (!window) {
        const limits = entry.snapshot.usageLimits;
        const usageOff = usageOffReason(entry);
        if (usageOff) {
          return [
            {
              entry,
              window: null,
              remainingPercent: 0,
              tone: "healthy",
              tracks: [],
              usageOff,
            },
          ];
        }
        const idle = !!limits && !limits.unavailable && limits.windows.length === 0;
        return idle
          ? [{ entry, window: null, remainingPercent: 100, tone: "healthy", tracks: [] }]
          : [];
      }
      const remainingPercent = Math.max(0, Math.min(100, 100 - window.usedPercent));
      const tracks = railRingTracks(entry.snapshot.usageLimits?.windows ?? [], window);
      return [{ entry, window, remainingPercent, tone: railRingTone(remainingPercent), tracks }];
    });
}

/**
 * The environment whose accounts the rail shows: the one the open thread (or its
 * draft) belongs to, so a remote thread reads that server's limits, else the
 * primary environment when no thread is open.
 */
export function resolveRailEnvironmentId(input: {
  readonly routeEnvironmentId: string | null;
  readonly draftEnvironmentId: EnvironmentId | null;
  readonly primaryEnvironmentId: EnvironmentId | null;
}): EnvironmentId | null {
  return (
    (input.routeEnvironmentId as EnvironmentId | null) ??
    input.draftEnvironmentId ??
    input.primaryEnvironmentId
  );
}

type RailActivityThread = Parameters<typeof resolveSidebarThreadStatus>[0] & {
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
  readonly archivedAt: string | null;
  readonly kind?: string | null | undefined;
};

/** Per project folder: threads waiting on the user (approval or input), and threads working. */
export type RailProjectActivity = { readonly needsYou: number; readonly working: number };

/**
 * Activity per project folder for the rail's project switcher, over the threads the sidebar
 * lists (not archived, no side chats). Folders with nothing live are left out.
 */
export function buildRailProjectActivity(
  groups: ReadonlyArray<Pick<SidebarProjectSnapshot, "projectKey" | "memberProjectRefs">>,
  threads: ReadonlyArray<RailActivityThread>,
): ReadonlyMap<string, RailProjectActivity> {
  const groupKeyByPhysicalKey = new Map<string, string>();
  for (const group of groups) {
    for (const ref of group.memberProjectRefs) {
      groupKeyByPhysicalKey.set(`${ref.environmentId}:${ref.projectId}`, group.projectKey);
    }
  }
  const activity = new Map<string, { needsYou: number; working: number }>();
  for (const thread of threads) {
    // Side chats and RockBot are not project work; RockBot's own button counts its waits.
    if (thread.archivedAt !== null || thread.kind != null || isSideChatThread(thread)) continue;
    // Each thread counts only its own wait: a blocked child agent is listed itself, so
    // counting it again on its lead would report one wait as two.
    const needsYou = threadOwnNeed(thread) !== null;
    if (
      !needsYou &&
      resolveSidebarThreadStatus({ ...thread, pendingSubagentRequest: null }) !== "working"
    ) {
      continue;
    }
    const groupKey = groupKeyByPhysicalKey.get(`${thread.environmentId}:${thread.projectId}`);
    if (groupKey === undefined) continue;
    const entry = activity.get(groupKey) ?? { needsYou: 0, working: 0 };
    if (needsYou) entry.needsYou += 1;
    else entry.working += 1;
    activity.set(groupKey, entry);
  }
  return activity;
}

/** The project button's accessible name: how many threads wait on the user, else whether one works. */
export function railProjectLabel(name: string, activity: RailProjectActivity | undefined): string {
  if (activity && activity.needsYou > 0) {
    return `${name}, ${activity.needsYou} ${activity.needsYou === 1 ? "needs" : "need"} you`;
  }
  if (activity && activity.working > 0) return `${name}, working`;
  return name;
}

/** The other machine a rail tile's folder lives on; null for a folder only on this one. */
export function railProjectMachine(
  project: Pick<SidebarProjectSnapshot, "memberProjects">,
  primaryEnvironmentId: EnvironmentId | null,
): { readonly environmentId: EnvironmentId; readonly description: string } | null {
  const remote = project.memberProjects.filter(
    (member) => member.environmentId !== primaryEnvironmentId,
  );
  const first = remote[0];
  if (!first) return null;
  const labels = [
    ...new Set(remote.map((member) => member.environmentLabel ?? "another computer")),
  ];
  const alsoHere = remote.length < project.memberProjects.length;
  return {
    environmentId: first.environmentId,
    description: `${alsoHere ? "Also on" : "On"} ${labels.join(", ")}`,
  };
}
