import { SmartphoneIcon } from "lucide-react";

import { usePrimarySettings, useUpdatePrimarySettings } from "../../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { describeTailscaleBlock, useTailscaleBlock } from "../../state/tailscaleAccess";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { describeQuickConnectStatus, resolveQuickConnectView } from "./connectPhone.logic";
import { openConnectDeviceDialog, openConnectPhoneDialog } from "./ConnectPhoneDialog";
import {
  CloudflareAccountPicker,
  useViewCodeRelaySetupState,
  useViewCodeRelayState,
} from "./QuickConnectPhone";
import { useTailscalePhoneAccess } from "./useTailscalePhoneAccess";

/** Top of Settings → Connections: the one-step way to pair a phone or another computer. */
export function ConnectPhoneSettingsSection() {
  const tailscale = useTailscalePhoneAccess();
  const quickView = resolveQuickConnectView(useViewCodeRelayState());
  const quickSetup = useViewCodeRelaySetupState();
  const updateSettings = useUpdatePrimarySettings();
  const tailscaleEnabled = usePrimarySettings((settings) => settings.tailscaleEnabled);
  const tailscaleBlock = useTailscaleBlock(usePrimaryEnvironmentId());
  // Only the setting is the user's to change; IT's policy and the environment switch are not.
  const tailscaleLocked = tailscaleBlock !== null && tailscaleBlock !== "setting";
  const quickOn =
    quickView.kind !== "off" && quickView.kind !== "not-set-up" && quickView.kind !== "loading";
  return (
    <SettingsSection
      title="Phone & computers"
      icon={<SmartphoneIcon aria-hidden className="size-4" />}
      id="connect-phone"
    >
      <SettingsRow
        title="Connect device"
        description="A phone, another computer, or this computer as a server. No account needed."
        control={
          <Button size="sm" onClick={() => openConnectDeviceDialog()}>
            Connect device
          </Button>
        }
      />
      <SettingsRow
        title="Quick connect"
        description={describeQuickConnectStatus(quickView, quickSetup)}
        control={
          // Setup, redeploy and removal live in the Connect device dialog's Phone view, under Quick connect.
          quickView.kind === "not-set-up" || quickSetup?.status === "running" ? (
            <Button size="sm" variant="outline" onClick={() => openConnectPhoneDialog("quick")}>
              {quickSetup?.status === "running" ? "Show" : "Set up"}
            </Button>
          ) : (
            <Switch
              checked={quickOn}
              disabled={quickView.kind === "loading"}
              onCheckedChange={(checked) =>
                updateSettings({ viewcodeRelay: { enabled: checked === true } })
              }
              aria-label="Quick connect"
            />
          )
        }
      >
        {quickSetup?.status === "needs-account" ? (
          <CloudflareAccountPicker setup={quickSetup} />
        ) : null}
      </SettingsRow>
      <SettingsRow
        title="Tailscale"
        description={
          tailscaleLocked
            ? describeTailscaleBlock(tailscaleBlock)
            : "Lets ViewCode run the Tailscale app for phone access, Tailscale HTTPS and opening files over Tailscale SSH. Turn it off where security software blocks Tailscale."
        }
        control={
          <Switch
            checked={tailscaleBlock === null && tailscaleEnabled}
            disabled={tailscaleLocked}
            onCheckedChange={(checked) => updateSettings({ tailscaleEnabled: checked === true })}
            aria-label="Tailscale"
          />
        }
      />
      {tailscale.access?.installed && tailscaleBlock === null ? (
        <SettingsRow
          title="Turn on Tailscale phone access at launch"
          description="Starts Tailscale HTTPS when ViewCode opens so a paired phone can reach this computer over your tailnet. Turning Tailscale HTTPS off also turns this off."
          control={
            <Switch
              checked={tailscale.access.automatic}
              onCheckedChange={(checked) => void tailscale.setAutomatic(checked === true)}
              aria-label="Turn on Tailscale phone access at launch"
            />
          }
        />
      ) : null}
    </SettingsSection>
  );
}
