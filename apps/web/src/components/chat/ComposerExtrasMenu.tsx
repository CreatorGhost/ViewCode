import { BugIcon, FolderIcon, KeyRoundIcon, PaperclipIcon, PlusIcon } from "lucide-react";
import { T } from "gt-react";
import { memo } from "react";

import { Menu, MenuCheckboxItem, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";

/**
 * The leading "+" capsule of the composer toolbar: one place for the extras
 * that would otherwise sit as loose buttons (attach files or a folder, debug mode). Dropping
 * files and pasting still work without it; this only consolidates the entry points.
 * The modes are switch items, laid out like the plain items so icons share one edge.
 */
export const ComposerExtrasMenu = memo(function ComposerExtrasMenu(props: {
  showAttach: boolean;
  disabled?: boolean;
  debugMode: boolean;
  onAttach: () => void;
  /** Present when a folder can be attached. */
  onPickFolder?: (() => void) | undefined;
  /** Present when the environment can keep a key out of chat. */
  onAddSecret?: (() => void) | undefined;
  onDebugModeChange: (debugMode: boolean) => void;
}) {
  const composerFloatingLayerProps = useComposerMenuProps();
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <ComposerControl
                  disabled={props.disabled}
                  data-composer-extras-trigger="true"
                  className="shrink-0 px-1.5!"
                  aria-label="Add to message"
                />
              }
            />
          }
        >
          <ComposerControlIcon icon={PlusIcon} opticalSize="large" />
        </TooltipTrigger>
        <TooltipPopup side="top">Attach files, secrets and debug mode</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" {...composerFloatingLayerProps}>
        {props.showAttach ? (
          <MenuItem disabled={props.disabled} onClick={props.onAttach}>
            <PaperclipIcon />
            Attach files
          </MenuItem>
        ) : null}
        {props.showAttach && props.onPickFolder ? (
          <MenuItem disabled={props.disabled} onClick={props.onPickFolder}>
            <FolderIcon />
            <T context="composer + menu item, opens a folder picker">Attach folder</T>
          </MenuItem>
        ) : null}
        {props.onAddSecret ? (
          <MenuItem disabled={props.disabled} onClick={props.onAddSecret}>
            <KeyRoundIcon />
            <T context="composer + menu item, opens a dialog to add an API key or password to the message">
              Add secret
            </T>
          </MenuItem>
        ) : null}
        <MenuCheckboxItem
          variant="switch"
          disabled={props.disabled}
          checked={props.debugMode}
          onCheckedChange={props.onDebugModeChange}
        >
          <BugIcon />
          Debug mode
        </MenuCheckboxItem>
      </MenuPopup>
    </Menu>
  );
});
