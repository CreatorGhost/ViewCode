import type { NavigationAction } from "@react-navigation/native";

import type { SettingsContentParamList } from "../../Stack";

type SettingsPageArgs<Page extends keyof SettingsContentParamList> =
  undefined extends SettingsContentParamList[Page]
    ? [params?: SettingsContentParamList[Page]]
    : [params: SettingsContentParamList[Page]];

/**
 * ViewCode's Settings pages live in one sheet stack (`SettingsSheet`), not on the root stack as
 * upstream's do. Pages shared with upstream open each other through this, which pushes the page
 * in that sheet, or presents the sheet when it is closed. Upstream's `openSettings` calls it.
 */
export function openSettingsPage<Page extends keyof SettingsContentParamList>(
  navigation: { readonly dispatch: (action: NavigationAction) => void },
  page: Page,
  ...[params]: SettingsPageArgs<Page>
): void {
  // Written out as `CommonActions.navigate` builds it, which would pull react-native into the
  // unit tests of `settings-navigation.ts`.
  navigation.dispatch({
    type: "NAVIGATE",
    payload: {
      name: "SettingsSheet",
      params: { screen: "SettingsContent", params: { screen: page, params } },
    },
  });
}
