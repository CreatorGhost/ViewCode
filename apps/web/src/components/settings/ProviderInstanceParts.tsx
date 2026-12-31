import { type MessageResolver } from "../../i18n/messages";
import {
  isProviderSwitchFixed,
  managedProviderEnableDenial,
  providerInstanceName,
  readProviderConfigText,
  withProviderEnabled,
} from "@t3tools/client-runtime/provider-instance-settings";
import {
  getProviderInstanceSummary,
  installedProviderVersion,
  providerStatusTone,
} from "@t3tools/client-runtime/provider-status";
import {
  hasProviderCompatibilityWarning,
  providerVersionState,
  type ProviderVersionState,
} from "@t3tools/client-runtime/provider-update";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceConfig } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { resolveProviderInstanceEnabled } from "@t3tools/contracts/settings";
import { msg, T, useGT } from "gt-react";
import { CheckIcon, DownloadIcon, LayersIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { normalizeProviderAccentColor } from "../../providerInstances";
import { getProviderInstallPresentation } from "./providerInstallPresentation";
import { useManagedPolicy } from "../../state/managedPolicy";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { ManagedControl } from "../ManagedPolicy";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { SettingResetButton } from "./settingsLayout";

export interface ProjectOverrideControl {
  readonly overridden: boolean;
  readonly mixed: boolean;
  readonly effectiveEnabled: boolean;
  readonly disabled: boolean;
  /** Why this environment cannot take a choice for the project. */
  readonly denial: string | undefined;
  readonly onChange: (next: boolean) => void;
  readonly onReset: () => void;
}

/** What the provider list and the open provider both say about it. */
export function providerInstanceView(
  {
    instance,
    provider,
    projectOverride,
    isUpdateDispatching,
    blockedByAdmin = false,
  }: {
    readonly instance: ProviderInstanceConfig;
    readonly provider: ServerProvider | undefined;
    readonly projectOverride:
      | Pick<ProjectOverrideControl, "effectiveEnabled" | "mixed">
      | undefined;
    readonly isUpdateDispatching: boolean;
    /** ViewCode: IT's machine-wide policy keeps this provider off, whatever the settings say. */
    readonly blockedByAdmin?: boolean | undefined;
  },
  resolve: MessageResolver,
) {
  const switchedOn =
    !blockedByAdmin &&
    (projectOverride?.effectiveEnabled ?? resolveProviderInstanceEnabled(instance));
  // On in some of a project's checkouts still runs there, so its status shows.
  const enabled = switchedOn || (!blockedByAdmin && projectOverride?.mixed === true);
  const installedVersion = providerVersionState(
    provider,
    { enabled, dispatching: isUpdateDispatching },
    resolve,
  );
  // ViewCode: a missing npm-based provider can be installed from here.
  const installOffer = blockedByAdmin
    ? null
    : getProviderInstallPresentation({
        installed: provider?.installed,
        advisory: provider?.versionAdvisory,
      });
  const version: ProviderVersionState = installOffer
    ? {
        ...installedVersion,
        advisory: installOffer,
        isReinstall: false,
        run: { label: resolve(msg("Install now")) },
      }
    : installedVersion;
  return {
    name: providerInstanceName(instance),
    switchedOn,
    enabled,
    tone: providerStatusTone(provider, enabled),
    summary: blockedByAdmin
      ? {
          headline: resolve(msg("Blocked by your organization")),
          detail: null,
          account: undefined,
        }
      : getProviderInstanceSummary(provider, enabled, resolve),
    versionLabel: installedProviderVersion(provider),
    version,
    isInstall: installOffer !== null,
    hasCompatibilityWarning: enabled && hasProviderCompatibilityWarning(provider),
  };
}

export function ProviderTitleIcon({
  instance,
  autoAccentColor,
}: {
  readonly instance: ProviderInstanceConfig;
  /** ViewCode: the color the app gives this account when the user picked none. */
  readonly autoAccentColor?: string | undefined;
}) {
  const accentColor = normalizeProviderAccentColor(instance.accentColor) ?? autoAccentColor;
  const local = readProviderConfigText(instance.config, "source") === "local";
  return (
    <ProviderInstanceIcon
      driverKind={instance.driver}
      displayName={providerInstanceName(instance)}
      accentColor={accentColor}
      acpRegistryAgentId={
        local ? undefined : (readProviderConfigText(instance.config, "agentId") ?? undefined)
      }
      acpRegistryIconUrl={
        local
          ? undefined
          : (readProviderConfigText(instance.config, "registryIconUrl") ?? undefined)
      }
      showBadge={Boolean(accentColor)}
      className="h-5 min-w-5"
      size="compact"
      iconClassName="size-4 text-foreground/80"
    />
  );
}

export function ProviderUpdateButton({
  label,
  tooltip,
  isInstall = false,
  isUpdating,
  onRun,
}: {
  readonly label: string;
  readonly isInstall?: boolean;
  readonly tooltip?: string | undefined;
  readonly isUpdating: boolean;
  readonly onRun: () => void;
}) {
  const gt = useGT();
  const button = (
    <Button
      type="button"
      size="xs"
      variant="outline"
      aria-busy={isUpdating}
      disabled={isUpdating}
      onClick={onRun}
    >
      {isUpdating ? <Spinner /> : <DownloadIcon />}
      {isUpdating ? (isInstall ? gt`Installing` : gt`Updating`) : label}
    </Button>
  );
  return tooltip === undefined || isUpdating ? (
    button
  ) : (
    <SharedTooltipTrigger render={button} label={tooltip} />
  );
}

function ProjectOverrideInheritance({
  projectEnabled,
  deviceEnabled,
}: {
  /** Null when the project's checkouts disagree. */
  readonly projectEnabled: boolean | null;
  readonly deviceEnabled: boolean;
}) {
  const gt = useGT();
  const layers = [
    {
      key: "project",
      label: gt({ context: "settings layer" })`Project`,
      enabled: projectEnabled,
      effective: true,
    },
    {
      key: "device",
      label: gt({ context: "settings layer" })`Device`,
      enabled: deviceEnabled,
      effective: false,
    },
  ];
  return (
    <Popover>
      <SharedTooltipTrigger
        render={
          <PopoverTrigger
            render={
              <Button
                size="icon-micro"
                variant="ghost-muted"
                aria-label={gt`Overridden for this project. Show where this value comes from`}
              />
            }
          />
        }
        label={
          <>
            <T>Overridden for this project</T>
          </>
        }
      >
        <LayersIcon className="size-3 text-primary" />
      </SharedTooltipTrigger>
      <PopoverPopup align="end" width="md" padding="none">
        <ol role="list" className="px-3 py-2.5 text-sm">
          {layers.map((layer) => (
            <li
              key={layer.key}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-1",
                layer.effective && "bg-foreground/[0.06]",
              )}
            >
              <span
                className={cn(
                  "min-w-0 truncate",
                  layer.effective ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {layer.label}
              </span>
              <span
                className={cn(
                  "flex items-center gap-1.5",
                  layer.effective ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {layer.enabled === null
                  ? gt({ context: "values differ across targets" })`Mixed`
                  : layer.enabled
                    ? gt({ context: "setting state" })`On`
                    : gt({ context: "setting state" })`Off`}
                {layer.effective ? (
                  <CheckIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
                ) : (
                  <span aria-hidden className="size-3.5 shrink-0" />
                )}
              </span>
            </li>
          ))}
        </ol>
      </PopoverPopup>
    </Popover>
  );
}

/** Turns the provider on or off, for the selected project when there is one. */
export function ProviderEnableControl({
  environmentId,
  instance,
  projectOverride,
  readOnly,
  blockedByAdmin,
  onUpdate,
}: {
  readonly environmentId: EnvironmentId;
  readonly instance: ProviderInstanceConfig;
  readonly blockedByAdmin: boolean;
  readonly projectOverride: ProjectOverrideControl | undefined;
  readonly readOnly: boolean;
  readonly onUpdate: (next: ProviderInstanceConfig) => Promise<boolean>;
}) {
  const gt = useGT();
  const denial = managedProviderEnableDenial(useManagedPolicy(environmentId), instance.driver);
  const name = providerInstanceName(instance);
  // ViewCode: the switch flips on click. The saved settings can take seconds to come back, and a
  // switch that ignores the click reads as broken. It shows the clicked value until this
  // instance's settings change (whatever the server stored) or the save fails.
  const [pending, setPending] = useState<{
    readonly value: boolean;
    readonly from: ProviderInstanceConfig;
  } | null>(null);
  if (pending !== null && pending.from !== instance) setPending(null);
  const deviceEnabled = pending?.value ?? resolveProviderInstanceEnabled(instance);
  const switchedOn = !blockedByAdmin && (projectOverride?.effectiveEnabled ?? deviceEnabled);
  const mixed = !blockedByAdmin && projectOverride?.mixed === true;
  return (
    <span className="flex shrink-0 items-center gap-1">
      {!blockedByAdmin && projectOverride?.overridden ? (
        <span className="flex items-center">
          <ProjectOverrideInheritance
            projectEnabled={mixed ? null : switchedOn}
            deviceEnabled={deviceEnabled}
          />
          <SettingResetButton
            ariaLabel={gt`Reset ${{ provider: name }} enablement to default`}
            tooltip={gt`Reset to the device setting`}
            disabled={projectOverride.disabled}
            onClick={projectOverride.onReset}
          />
        </span>
      ) : null}
      {/* The policy refuses switching it on; switching it off stays the user's call. */}
      <ManagedControl
        reason={projectOverride?.denial ?? (switchedOn || mixed ? undefined : denial)}
      >
        <Switch
          checked={switchedOn}
          mixed={mixed}
          disabled={
            blockedByAdmin ||
            isProviderSwitchFixed(instance.driver) ||
            (projectOverride ? projectOverride.disabled : readOnly)
          }
          onCheckedChange={(checked) => {
            const next = checked && denial === undefined;
            if (projectOverride) {
              projectOverride.onChange(next);
              return;
            }
            const sent = { value: next, from: instance };
            setPending(sent);
            void onUpdate(withProviderEnabled(instance, next)).then((saved) => {
              if (!saved) setPending((current) => (current === sent ? null : current));
            });
          }}
          aria-label={gt`Enable ${{ provider: name }}`}
        />
      </ManagedControl>
    </span>
  );
}
