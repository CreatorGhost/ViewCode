import { KeyRoundIcon, ShieldCheckIcon, ShieldEllipsisIcon } from "lucide-react";

import { OnePasswordIcon, type Icon } from "../Icons";

export type SupportedSecretProviderKind =
  | "one_password"
  | "bitwarden"
  | "bitwarden_secrets_manager";

export const SUPPORTED_SECRET_PROVIDER_KINDS: ReadonlyArray<SupportedSecretProviderKind> = [
  "one_password",
  "bitwarden",
  "bitwarden_secrets_manager",
];

export const SECRET_PROVIDER_KINDS: Readonly<
  Record<SupportedSecretProviderKind, { readonly name: string; readonly icon: Icon }>
> = {
  one_password: { name: "1Password", icon: OnePasswordIcon },
  bitwarden: { name: "Bitwarden", icon: ShieldCheckIcon },
  bitwarden_secrets_manager: { name: "Bitwarden Secrets Manager", icon: ShieldEllipsisIcon },
};

export function secretProviderKindIcon(kind: string): Icon {
  return kind in SECRET_PROVIDER_KINDS
    ? SECRET_PROVIDER_KINDS[kind as SupportedSecretProviderKind].icon
    : KeyRoundIcon;
}
