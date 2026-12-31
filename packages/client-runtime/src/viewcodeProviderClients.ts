// oxlint-disable t3code/no-untranslated-copy -- Labels are product names, and packageFieldText translates the key fields.
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { CommandCodeSettings, DevinSettings, DroidSettings } from "@t3tools/contracts/settings";
import { defineProviderClient } from "@t3tools/provider-core/client";

/** ViewCode's own providers, which join upstream's shared registry in `providerClients.ts`. */
export const viewCodeProviderClients = [
  defineProviderClient({
    driverKind: ProviderDriverKind.make("commandCode"),
    label: "Command Code",
    settingsSchema: CommandCodeSettings,
    badgeLabel: "Early Access",
  }),
  defineProviderClient({
    driverKind: ProviderDriverKind.make("droid"),
    label: "Droid",
    settingsSchema: DroidSettings,
    signInKey: {
      name: "FACTORY_API_KEY",
      label: "Factory API key",
      placeholder: "Paste API key",
      action: "Use API key",
      choice: "Sign in, or use an API key.",
    },
  }),
  defineProviderClient({
    driverKind: ProviderDriverKind.make("devin"),
    label: "Devin",
    settingsSchema: DevinSettings,
    signInKey: {
      name: "WINDSURF_API_KEY",
      label: "Windsurf API key",
      placeholder: "Paste API key",
      action: "Use API key",
      choice: "Sign in, or use an API key.",
    },
  }),
];
