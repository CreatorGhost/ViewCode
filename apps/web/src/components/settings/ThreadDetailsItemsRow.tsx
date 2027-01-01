import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { ThreadDetailsItemsMenuItems } from "../chat/ThreadDetailsItemsMenu";
import {
  isDefaultThreadDetailsOrder,
  isDefaultThreadDetailsVisibility,
  resolveThreadDetailsOrder,
  resolveThreadDetailsVisibility,
  RESET_THREAD_DETAILS_ITEMS,
  THREAD_DETAILS_ITEMS,
} from "../chat/threadDetailsItems";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

export function ThreadDetailsItemsRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const visibility = useClientSettings(resolveThreadDetailsVisibility);
  const order = useClientSettings(resolveThreadDetailsOrder);
  const enabled = THREAD_DETAILS_ITEMS.filter((item) => visibility[item.id]).length;
  return (
    <SettingsRow
      {...searchableSetting("thread-details-items")}
      description={gt`Choose what the thread details card shows. On the card, right-click for this list or drag an item to move it.`}
      resetAction={
        isDefaultThreadDetailsVisibility(visibility) &&
        isDefaultThreadDetailsOrder(order) ? null : (
          <SettingResetButton
            ariaLabel={gt`Reset thread details to default`}
            onClick={() => updateClientSettings(RESET_THREAD_DETAILS_ITEMS)}
          />
        )
      }
      control={
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-between sm:w-40"
                aria-label={gt`Thread details: ${{ enabled }} of ${{ total: THREAD_DETAILS_ITEMS.length }} on`}
              />
            }
          >
            {gt`${{ enabled }} of ${{ total: THREAD_DETAILS_ITEMS.length }} on`}
            <ChevronDownIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="end">
            <ThreadDetailsItemsMenuItems />
          </MenuPopup>
        </Menu>
      }
    />
  );
}

/** ViewCode: whether thread details dock beside the chat or always open as a popup. */
export function ThreadDetailsPresentationRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const presentation = useClientSettings(
    (settings) => settings.threadDetailsPresentation ?? "panel",
  );
  const labels = { panel: gt`Side panel (default)`, popover: gt`Popup` };
  return (
    <SettingsRow
      {...searchableSetting("thread-details-presentation")}
      description={gt`Side panel docks thread details beside the chat when the window has room, and opens a popup when it does not. Popup never docks.`}
      resetAction={
        presentation === "panel" ? null : (
          <SettingResetButton
            ariaLabel={gt`Reset open thread details as to default`}
            onClick={() => updateClientSettings({ threadDetailsPresentation: "panel" })}
          />
        )
      }
      control={
        <div className="w-full sm:w-40">
          <Select
            value={presentation}
            onValueChange={(value) => {
              if (value === "panel" || value === "popover")
                void updateClientSettings({ threadDetailsPresentation: value });
            }}
          >
            <SelectTrigger
              size="sm"
              className="w-full min-w-0"
              aria-label={gt`Open thread details as`}
            >
              <SelectValue>{labels[presentation]}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem value="panel">{labels.panel}</SelectItem>
              <SelectItem value="popover">{labels.popover}</SelectItem>
            </SelectPopup>
          </Select>
        </div>
      }
    />
  );
}
