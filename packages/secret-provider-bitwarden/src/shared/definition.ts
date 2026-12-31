import { SecretProviderKind } from "@t3tools/contracts/settings";
import { defineSecretProvider } from "@t3tools/secret-provider-core/shared/definition";
import * as Schema from "effect/Schema";

const MAX_REFERENCE_LENGTH = 1024;

// Both CLIs read their credentials from the server's environment (`BWS_ACCESS_TOKEN`,
// `BW_SESSION`), so nothing secret is stored in settings.

export const BitwardenSecretsManagerConfig = Schema.Struct({});
export type BitwardenSecretsManagerConfig = typeof BitwardenSecretsManagerConfig.Type;

export const BitwardenVaultConfig = Schema.Struct({});
export type BitwardenVaultConfig = typeof BitwardenVaultConfig.Type;

// `bws` addresses a secret only by its id, so the reference is that UUID behind our own scheme.
const SECRET_ID = /^bws:\/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function secretsManagerSecretId(reference: string): string | undefined {
  return SECRET_ID.exec(reference)?.[1];
}

export const secretsManagerDefinition = defineSecretProvider({
  kind: SecretProviderKind.make("bitwarden_secrets_manager"),
  label: "Bitwarden Secrets Manager",
  configSchema: BitwardenSecretsManagerConfig,
  isReference: (reference) =>
    reference.length <= MAX_REFERENCE_LENGTH && secretsManagerSecretId(reference) !== undefined,
  referencePlaceholder: "bws://00000000-0000-0000-0000-000000000000",
  invalidReferenceMessage: "Use a Bitwarden Secrets Manager reference like bws://<secret id>.",
});

/** Fields `bw get <field> <item>` prints directly; any other name is a custom field on the item. */
export const BUILT_IN_VAULT_FIELDS = ["password", "username", "totp", "uri", "notes"] as const;

// An item is named by id or by an exact name. Each part is passed to `bw` as an argument, so it
// can never start with `-`, and has no `/`, so `bw://item/field` always splits one way.
const NAME = String.raw`[A-Za-z0-9._](?:[A-Za-z0-9 ._-]*[A-Za-z0-9._-])?`;
const VAULT_REFERENCE = new RegExp(String.raw`^bw://(${NAME})/(${NAME})$`);

export interface VaultReference {
  readonly item: string;
  readonly field: string;
}

export function parseVaultReference(reference: string): VaultReference | undefined {
  if (reference.length > MAX_REFERENCE_LENGTH) return undefined;
  const match = VAULT_REFERENCE.exec(reference);
  return match ? { item: match[1]!, field: match[2]! } : undefined;
}

export const vaultDefinition = defineSecretProvider({
  kind: SecretProviderKind.make("bitwarden"),
  label: "Bitwarden",
  configSchema: BitwardenVaultConfig,
  isReference: (reference) => parseVaultReference(reference) !== undefined,
  referencePlaceholder: "bw://item/password",
  invalidReferenceMessage: "Use a Bitwarden reference like bw://item/password.",
});
