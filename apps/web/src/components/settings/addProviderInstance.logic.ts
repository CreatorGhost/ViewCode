import { isAccountDriver, type AccountDriver } from "@t3tools/shared/providerAccounts";

const isBlank = (value: unknown) => typeof value !== "string" || value.trim() === "";

/**
 * ViewCode: a Claude or Codex account saved without a folder of its own reads the first account's
 * login. Such an account is added through `addProviderAccount`, which gives it one.
 */
export function newAccountNeedsOwnHome(input: {
  readonly kind: string;
  readonly driver: string;
  readonly config: Record<string, unknown> | undefined;
  /** A policy that owns the folder decides it; nothing is created then. */
  readonly homeLocked: boolean;
}): input is typeof input & { readonly driver: AccountDriver } {
  return (
    input.kind === "provider" &&
    isAccountDriver(input.driver) &&
    !input.homeLocked &&
    isBlank(input.config?.homePath) &&
    isBlank(input.config?.shadowHomePath)
  );
}

/** What else was typed under More, to save onto the account once it has its folder. */
export function hasOtherAccountConfig(config: Record<string, unknown> | undefined): boolean {
  return Object.entries(config ?? {}).some(
    ([key, value]) =>
      key !== "homePath" &&
      key !== "shadowHomePath" &&
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0),
  );
}
