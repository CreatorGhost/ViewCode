import { msg } from "gt-react-native";
import type { ViewStyle } from "react-native";

import { m, type MessageResolver } from "../../i18n/messages";
import type { MobileThemeVariables } from "../../lib/mobileTheme";

export const THREAD_LIST_V2_MONO_FONT = "monospace";
export const THREAD_LIST_V2_ROW_CONTENT_CLASS_NAME = "px-6 py-2.5";
export const THREAD_LIST_V2_FOLDER_ROW_CONTENT_CLASS_NAME = "pl-[37px] pr-3";
export const THREAD_LIST_V2_SIDEBAR_FOLDER_ROW_CONTENT_CLASS_NAME = "pl-[30px] pr-3";
export const THREAD_LIST_V2_ROW_DIVIDERS = false;
/** Clean list: the provider glyph leads the title instead of trailing the meta line. */
export const THREAD_LIST_V2_PROVIDER_LEADS_TITLE = true;
/** Synara-style meta line: an icon leads the machine and the branch. */
export const THREAD_LIST_V2_META_ICONS = true;
export const THREAD_LIST_V2_SIDEBAR_ROW_STYLE = {
  borderRadius: 20,
  paddingHorizontal: 12,
  paddingVertical: 10,
} satisfies ViewStyle;
export const THREAD_LIST_V2_SIDEBAR_ROW_CONTAINER_STYLE = {
  borderRadius: 20,
  overflow: "hidden",
  marginHorizontal: 8,
  marginVertical: 2,
} satisfies ViewStyle;

export const selectedThreadRowColors = {
  foregroundClassName: "text-thread-selected-foreground",
  mutedForegroundClassName: "text-thread-selected-foreground-muted",
  iconTintClassName: "accent-thread-selected-foreground",
  mutedIconTintClassName: "accent-thread-selected-foreground-muted",
};

export function getThreadListV2NewBranchMenuTitle(branch: string, resolve: MessageResolver = m) {
  return resolve(msg`New thread on ${{ branch }}`);
}

export function getThreadListV2RowAppearance(
  theme: MobileThemeVariables,
  sidebarPane: boolean,
  selected: boolean,
  /** Inside a Home folder card: a flat row, the card draws the box. */
  inFolderCard = false,
) {
  const selectedBackgroundColor = theme["--color-thread-selected"];
  // Clean list: Home rows sit flat on their folder card; the sidebar keeps its pills.
  const backgroundColor =
    theme[
      sidebarPane ? "--color-drawer" : inFolderCard ? "--color-grouped-card" : "--color-screen"
    ];
  const radius = sidebarPane ? 20 : 0;
  const style: ViewStyle = {
    backgroundColor: selected ? selectedBackgroundColor : backgroundColor,
    borderRadius: radius,
  };
  const swipeContainerStyle: ViewStyle = sidebarPane
    ? { borderRadius: radius, overflow: "hidden", marginHorizontal: 8, marginVertical: 2 }
    : { overflow: "hidden" };

  return {
    className: undefined,
    interactionClassName: sidebarPane ? "bg-thread-hover" : "bg-row-hover",
    interactionOpacity: selected ? 0 : 1,
    foregroundClassName: sidebarPane ? "text-drawer-foreground" : "text-foreground",
    mutedForegroundClassName: sidebarPane
      ? "text-drawer-foreground-muted"
      : "text-foreground-muted",
    tertiaryForegroundClassName: sidebarPane
      ? "text-drawer-foreground-muted"
      : "text-foreground-tertiary",
    mutedIconTintClassName: sidebarPane
      ? "accent-drawer-foreground-muted"
      : "accent-foreground-muted",
    tertiaryIconTintClassName: sidebarPane
      ? "accent-drawer-foreground-muted"
      : "accent-foreground-tertiary",
    style,
    cardStyle: sidebarPane ? { ...style, ...THREAD_LIST_V2_SIDEBAR_ROW_STYLE } : style,
    swipeContainerStyle,
    swipeBackgroundColor: backgroundColor,
    providerIconSurfaceColor: selected ? selectedBackgroundColor : backgroundColor,
  };
}
