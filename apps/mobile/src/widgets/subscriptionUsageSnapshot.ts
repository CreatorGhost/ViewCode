import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  providersWithLimits,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import { msg, plural, part } from "gt-react-native";

import { m, type MessageResolver } from "../i18n/messages";
import type { WidgetTheme } from "./widgetTheme";

/**
 * Copy for the widget, which runs without the app's catalogs. `{name}` tokens are filled in by the
 * widget; `moreInApp` is keyed by count.
 */
export interface SubscriptionUsageText {
  refresh: string;
  noSessionLimit: string;
  noWeeklyLimit: string;
  subscriptionRemaining: string;
  percentLeft: string;
  windowPercentLeft: string;
  left: string;
  notApplicable: string;
  openApp: string;
  noLimits: string;
  asOf: string;
  tapToConnect: string;
  providerAccessibility: string;
  windowAccessibility: string;
  moreInApp: Record<string, string>;
}

export interface SubscriptionUsageSnapshot {
  theme?: WidgetTheme;
  url?: string;
  text?: SubscriptionUsageText;
  /** The oldest reading behind the snapshot, or 0 before the first one. */
  checkedAt: number;
  providers: Array<{
    driver: string;
    name: string;
    /** A pooled account count, why there is nothing to show, or empty. */
    detail: string;
    windows: Array<{
      kind?: string;
      label: string;
      remaining: number;
      /** When the window next refills, or 0 when the provider does not say. */
      resetAt: number;
    }>;
    totalWindows: number;
  }>;
}

export const WIDGET_REFRESH_INTERVAL = 5 * 60_000;

// Codex and Claude lead, matching the Limits tab; drivers not listed follow in pool order.
const DRIVER_ORDER = [
  "codex",
  "claudeAgent",
  "cursor",
  "grok",
  "opencode",
  "antigravity",
  "commandCode",
  "droid",
  "devin",
  "pi",
];

/** Bound probes across config updates, reconnects, and foreground transitions. */
export function createWidgetRefresher<Id>(refresh: (id: Id) => Promise<unknown>) {
  const attempted = new Map<Id, number>();
  const pending = new Set<Id>();
  const run = async (connected: readonly Id[], now: number) => {
    await Promise.allSettled(
      connected.map(async (id) => {
        if (pending.has(id) || now - (attempted.get(id) ?? -Infinity) < WIDGET_REFRESH_INTERVAL)
          return;
        attempted.set(id, now);
        pending.add(id);
        try {
          await refresh(id);
        } finally {
          pending.delete(id);
        }
      }),
    );
  };
  return Object.assign(run, {
    resetCooldown: () => {
      attempted.clear();
    },
  });
}

function subscriptionUsageText(
  resolve: MessageResolver,
  maxHiddenWindows: number,
): SubscriptionUsageText {
  return {
    refresh: resolve(msg`Open ${{ app: "ViewCode" }} to refresh`),
    noSessionLimit: resolve(msg("No session limit reported")),
    noWeeklyLimit: resolve(msg("No weekly limit reported")),
    subscriptionRemaining: resolve(msg("Subscription remaining")),
    percentLeft: resolve(msg`${{ remaining: "{remaining}" }}% left`),
    windowPercentLeft: resolve(
      msg`${{ window: "{window}" }} · ${{ remaining: "{remaining}" }}% left`,
    ),
    left: resolve(msg({ context: "follows a bold percentage, as in 40% left" })`left`),
    notApplicable: resolve(msg({ context: "no usage limit for the chosen period" })`N/A`),
    openApp: resolve(msg`Open ${{ app: "ViewCode" }}`),
    noLimits: resolve(msg("No subscription limits available.")),
    asOf: resolve(msg`As of ${{ time: "{time}" }}`),
    tapToConnect: resolve(msg`Tap to connect in ${{ app: "ViewCode" }}`),
    providerAccessibility: resolve(
      // oxlint-disable-next-line t3code/no-untranslated-copy -- placeholders the widget fills in
      msg`${{ provider: "{provider}" }}. ${{ detail: "{detail}" }}.`,
    ),
    windowAccessibility: resolve(
      // oxlint-disable-next-line t3code/no-untranslated-copy -- placeholders the widget fills in
      msg`${{ provider: "{provider}" }}, ${{ window: "{window}" }}, ${{ remaining: "{remaining}" }} percent remaining. ${{ reset: "{reset}" }}. ${{ detail: "{detail}" }}.`,
    ),
    moreInApp: Object.fromEntries(
      Array.from({ length: maxHiddenWindows }, (_, index) => [
        String(index + 1),
        resolve(
          msg`${plural(
            { count: index + 1 },
            {
              one: part`${{ count: index + 1 }} more in ${{ app: "ViewCode" }}`,
              other: part`${{ count: index + 1 }} more in ${{ app: "ViewCode" }}`,
            },
          )}`,
        ),
      ]),
    ),
  };
}

/**
 * Deduplicate accounts before pooling, and only publish display data to the OS.
 * Readings never expire here: the widget keeps showing the last one, with its
 * age, until the app publishes a newer one.
 */
export function buildSubscriptionUsageSnapshot(
  presentations: LimitPresentations,
  url: string,
  maxWindowsPerProvider = 6,
  resolve: MessageResolver = m,
): SubscriptionUsageSnapshot {
  const pools = collectLimitPools(collectLimitAccounts(presentations), 0);
  const configured = [...presentations.values()].flatMap((presentation) =>
    // API-key accounts have no subscription to show.
    providersWithLimits(presentation.serverConfig?.providers ?? [])
      .filter((provider) => provider.usageLimits?.unavailable?.reason !== "unsupported")
      .map((provider): string => provider.driver),
  );
  const drivers = [...new Set<string>([...pools.map((pool) => pool.driver), ...configured])];
  const checked = pools
    .flatMap((pool) => pool.accounts.map((account) => Date.parse(account.limits.checkedAt)))
    .filter(Number.isFinite);
  const providers = drivers.map((driver) => {
    const pool = pools.find((candidate) => candidate.driver === driver);
    const name = PROVIDER_DISPLAY_NAMES[driver as keyof typeof PROVIDER_DISPLAY_NAMES] ?? driver;
    const ordered = pool ? displayLimitWindows(pool) : [];
    if (!pool || ordered.length === 0)
      return {
        driver,
        name,
        detail: resolve(msg("No data yet")),
        windows: [],
        totalWindows: 0,
      };
    const tightest = [...ordered].sort((a, b) => a.remainingPercent - b.remainingPercent);
    // Keep a session and weekly limit when scoped limits fill the storage budget.
    const kept = new Set(
      [
        ordered.find((window) => window.kind === "session"),
        ordered.find((window) => window.kind === "weekly"),
        ...tightest,
      ]
        .filter((window) => window !== undefined)
        .slice(0, maxWindowsPerProvider),
    );
    return {
      driver,
      name,
      detail:
        pool.accounts.length > 1
          ? resolve(
              msg`${plural(
                { count: pool.accounts.length },
                {
                  one: part`${{ count: pool.accounts.length }} account`,
                  other: part`${{ count: pool.accounts.length }} accounts`,
                },
              )}`,
            )
          : "",
      totalWindows: ordered.length,
      windows: ordered
        .filter((window) => kept.has(window))
        .map((window) => ({
          kind: window.kind,
          label: window.label,
          remaining: Math.round(window.remainingPercent),
          resetAt: window.resets[0]?.at ?? 0,
        })),
    };
  });
  const rank = (driver: string) => {
    const index = DRIVER_ORDER.indexOf(driver);
    return index < 0 ? DRIVER_ORDER.length : index;
  };
  const sorted = providers.sort(
    (a, b) =>
      Number(b.windows.length > 0) - Number(a.windows.length > 0) ||
      rank(a.driver) - rank(b.driver),
  );
  return {
    checkedAt: checked.length > 0 ? Math.min(...checked) : 0,
    // Readings first, so a small widget spends its space on numbers.
    providers: sorted,
    url,
    // The Android widget counts hidden rows across providers, a note row included.
    text: subscriptionUsageText(
      resolve,
      sorted.reduce((sum, provider) => sum + Math.max(1, provider.totalWindows), 0),
    ),
  };
}

/** Future refills, soonest first: the moments a widget showing this snapshot changes. */
export function subscriptionUsageDeadlines(snapshot: SubscriptionUsageSnapshot, now: number) {
  return [
    ...new Set(
      snapshot.providers.flatMap((provider) => provider.windows.map((window) => window.resetAt)),
    ),
  ]
    .filter((at) => at > now)
    .sort((a, b) => a - b);
}

/** One entry now and one per refill, so iOS redraws each window as it resets. */
export function subscriptionUsageTimeline(snapshot: SubscriptionUsageSnapshot, now: number) {
  return [now, ...subscriptionUsageDeadlines(snapshot, now)].map((date) => ({
    date: new Date(date),
    props: snapshot,
  }));
}
