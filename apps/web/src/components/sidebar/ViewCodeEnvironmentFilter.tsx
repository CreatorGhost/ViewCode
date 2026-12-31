import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { part, plural, useGT } from "gt-react";
import { ServerIcon } from "lucide-react";

import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import {
  Menu,
  MenuCheckboxItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

/**
 * Which machines' projects and chats the sidebar lists. Upstream keeps this inside its project
 * menu; ViewCode's project filter is the rail, so the title row carries it instead. Hidden with
 * one machine and nothing to undo.
 */
export function ViewCodeEnvironmentFilter(props: {
  readonly environments: readonly {
    readonly environmentId: EnvironmentId;
    readonly label: string;
  }[];
  readonly excludedEnvironmentIds: ReadonlySet<EnvironmentId>;
  readonly machineByEnvironmentId: ReadonlyMap<EnvironmentId, EnvironmentMachineKind>;
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly onChange: (excludedIds: ReadonlySet<EnvironmentId>) => void;
}) {
  const gt = useGT();
  const selected = props.environments.filter(
    (environment) => !props.excludedEnvironmentIds.has(environment.environmentId),
  );
  const filtered = selected.length < props.environments.length;
  if (props.environments.length <= 1 && !filtered) return null;
  const label = !filtered
    ? gt`All environments`
    : selected.length === 0
      ? gt`No environments`
      : selected.length === 1
        ? selected[0]!.label
        : gt`${plural(
            { count: selected.length },
            {
              one: part`${{ count: selected.length }} environments`,
              other: part`${{ count: selected.length }} environments`,
            },
          )}`;
  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarHeaderIconButton
            label={gt`Filter environments: ${{ environments: label }}`}
            aria-pressed={filtered}
          />
        }
      >
        <ServerIcon className={filtered ? "text-primary" : undefined} />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuCheckboxItem
          checked={!filtered}
          onCheckedChange={(checked) =>
            props.onChange(
              checked
                ? new Set()
                : new Set(props.environments.map((environment) => environment.environmentId)),
            )
          }
        >
          {gt`All environments`}
        </MenuCheckboxItem>
        <MenuSeparator />
        {props.environments.map((environment) => (
          <MenuCheckboxItem
            key={environment.environmentId}
            checked={!props.excludedEnvironmentIds.has(environment.environmentId)}
            onCheckedChange={(checked) => {
              const next = new Set(props.excludedEnvironmentIds);
              if (checked) next.delete(environment.environmentId);
              else next.add(environment.environmentId);
              props.onChange(next);
            }}
          >
            <EnvironmentMachineIcon
              aria-hidden
              kind={props.machineByEnvironmentId.get(environment.environmentId) ?? "server"}
              className="size-3.5 shrink-0 text-muted-foreground"
            />
            <MenuItemLabel dir="auto">{environment.label}</MenuItemLabel>
            {environment.environmentId === props.primaryEnvironmentId ? (
              <span className="text-xs text-muted-foreground">{gt`This machine`}</span>
            ) : null}
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
