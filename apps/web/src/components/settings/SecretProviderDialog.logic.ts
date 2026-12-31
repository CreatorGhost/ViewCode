import { SecretProviderId } from "@t3tools/contracts/secretReference";
import {
  SecretProviderKind,
  SecretProviderLabel,
  type SecretProviderConfig,
} from "@t3tools/contracts/settings";
import {
  OnePasswordSecretProviderConfig,
  type OnePasswordAccount,
} from "@t3tools/secret-provider-onepassword/shared/definition";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { mSource, msg } from "gt-react";

import type { MessageResolver } from "../../i18n/messages";
import type { SupportedSecretProviderKind } from "./secretProviderKinds";

const decodeSecretProviderId = Schema.decodeOption(SecretProviderId);
const decodeOnePasswordConfig = Schema.decodeUnknownOption(OnePasswordSecretProviderConfig);

export type ClassifiedSecretProvider =
  | { readonly kind: "one_password"; readonly account: OnePasswordAccount }
  | { readonly kind: "bitwarden" }
  | { readonly kind: "bitwarden_secrets_manager" }
  | { readonly kind: "unsupported" };

/** Unknown kinds and configs that no longer decode are shown read-only; removal stays available. */
export function classifySecretProvider(provider: SecretProviderConfig): ClassifiedSecretProvider {
  switch (provider.kind) {
    case "one_password": {
      const decoded = decodeOnePasswordConfig(provider.config);
      return decoded._tag === "Some"
        ? { kind: "one_password", account: decoded.value.account }
        : { kind: "unsupported" };
    }
    // Bitwarden reads its credentials from the server's environment, so its config has no fields.
    case "bitwarden":
      return { kind: "bitwarden" };
    case "bitwarden_secrets_manager":
      return { kind: "bitwarden_secrets_manager" };
    default:
      return { kind: "unsupported" };
  }
}

/** Stable and readable in settings.json, so re-adding a provider under the same name restores its variables. */
function secretProviderIdFromName(name: string): SecretProviderId | null {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64)
    .replace(/-$/, "");
  return Option.getOrNull(decodeSecretProviderId(slug));
}

/** Names with no Latin letter or digit (Cyrillic, CJK) have no slug, so they take the first free generic id. */
function fallbackSecretProviderId(
  kind: SupportedSecretProviderKind,
  existingIds: ReadonlySet<string>,
): SecretProviderId {
  const base = kind.replaceAll("_", "-");
  for (let n = 1; ; n += 1) {
    const id = SecretProviderId.make(n === 1 ? base : `${base}-${n}`);
    if (!existingIds.has(id)) return id;
  }
}

export interface SecretProviderDraft {
  readonly kind: SupportedSecretProviderKind;
  readonly name: string;
  /** 1Password only. */
  readonly account: string;
}

export const emptySecretProviderDraft: SecretProviderDraft = {
  kind: "one_password",
  name: "",
  account: "",
};

export function draftFromSecretProvider(provider: SecretProviderConfig): SecretProviderDraft {
  const classified = classifySecretProvider(provider);
  return {
    kind: classified.kind === "unsupported" ? "one_password" : classified.kind,
    name: provider.label,
    account: classified.kind === "one_password" ? classified.account : "",
  };
}

export type SecretProviderTarget =
  | { readonly mode: "add" }
  | { readonly mode: "edit"; readonly id: SecretProviderId };

export type SecretProviderDraftIssues = {
  readonly [Field in Exclude<keyof SecretProviderDraft, "kind">]?: string;
};

function decodeField<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: string,
  emptyMessage: string,
): Result.Result<S["Type"], string> {
  const trimmed = value.trim();
  if (trimmed.length === 0) return Result.fail(emptyMessage);
  return Result.mapError(Schema.decodeResult(schema)(trimmed), (error) => error.message);
}

/** The settings entry a draft adds or replaces, or every field that blocks it, one message each. */
export function secretProviderFromDraft(
  draft: SecretProviderDraft,
  existingIds: ReadonlySet<string>,
  target: SecretProviderTarget,
  resolve: MessageResolver = mSource,
): Result.Result<
  { readonly id: SecretProviderId; readonly config: SecretProviderConfig },
  SecretProviderDraftIssues
> {
  const label = decodeField(SecretProviderLabel, draft.name, resolve(msg("Enter a name.")));
  const account =
    draft.kind === "one_password"
      ? decodeField(
          OnePasswordSecretProviderConfig.fields.account,
          draft.account,
          resolve(msg("Enter the 1Password account.")),
        )
      : Result.succeed(undefined);

  let id: SecretProviderId | null = null;
  let nameIssue: string | undefined;
  if (Result.isFailure(label)) {
    nameIssue = label.failure;
  } else if (target.mode === "edit") {
    id = target.id;
  } else {
    id =
      secretProviderIdFromName(label.success) ?? fallbackSecretProviderId(draft.kind, existingIds);
    if (existingIds.has(id)) nameIssue = resolve(msg("A secret provider with this name exists."));
  }

  if (
    id === null ||
    nameIssue !== undefined ||
    Result.isFailure(label) ||
    Result.isFailure(account)
  ) {
    return Result.fail({
      ...(nameIssue === undefined ? {} : { name: nameIssue }),
      ...(Result.isFailure(account) ? { account: account.failure } : {}),
    });
  }
  return Result.succeed({
    id,
    config: {
      kind: SecretProviderKind.make(draft.kind),
      label: label.success,
      config: account.success === undefined ? {} : { account: account.success },
    },
  });
}
