import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useParams } from "@tanstack/react-router";
import type { MouseEventHandler, ReactElement } from "react";

import { useOtherRunningAgents } from "../../state/viewcodeShellSelections";
import { composerFloatingLayerProps } from "../chat/composerEventScope";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAgentControlActions } from "./useAgentControlActions";

/**
 * The composer's Stop button. When other agents in this thread's agent tree
 * are running it opens a choice: stop only this agent, or stop (and pause)
 * the whole tree. Otherwise it stops this thread directly, as before.
 * `render` draws the button; it gets `onClick` only in the direct case.
 */
export function AgentStopButton(props: {
  threadRef?: ScopedThreadRef | null | undefined;
  disabled?: boolean | undefined;
  tooltip?: string | undefined;
  onStopThis: MouseEventHandler;
  render: (buttonProps: { readonly onClick?: MouseEventHandler }) => ReactElement;
}) {
  const { onStopThis, render } = props;
  const params = useParams({ strict: false });
  const routeRef =
    params.environmentId && params.threadId
      ? scopeThreadRef(EnvironmentId.make(params.environmentId), ThreadId.make(params.threadId))
      : null;
  // An explicit null is a draft pane, which must never inherit the focused route's tree.
  const ref = props.threadRef === undefined ? routeRef : props.threadRef;
  const othersRunning = useOtherRunningAgents(ref);
  const { stop } = useAgentControlActions();
  const withTooltip = (trigger: ReactElement) =>
    props.tooltip ? (
      <Tooltip>
        <TooltipTrigger render={trigger} />
        <TooltipPopup>{props.tooltip}</TooltipPopup>
      </Tooltip>
    ) : (
      trigger
    );

  if (props.disabled) return withTooltip(render({}));
  if (ref === null || othersRunning.length === 0)
    return withTooltip(render({ onClick: onStopThis }));

  return (
    <Menu>
      {withTooltip(<MenuTrigger render={render({})} />)}
      <MenuPopup align="end" side="top" {...composerFloatingLayerProps}>
        <MenuItem onClick={onStopThis}>Stop this agent</MenuItem>
        <MenuItem onClick={() => void stop(ref, "tree")}>
          Stop all agents ({othersRunning.length + 1} running)
        </MenuItem>
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>Also running</MenuGroupLabel>
          {othersRunning.map((entry) => (
            <MenuItem key={entry.id} disabled>
              {entry.title}
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
