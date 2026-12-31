import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { defaultSecretProviderName, secretProviderFromDraft } from "./SecretProviderDialog.logic";

describe("secretProviderFromDraft", () => {
  it("adds a provider keyed by its name and reports every field that blocks it", () => {
    expect(
      secretProviderFromDraft(
        { kind: "one_password", name: "  1Password!  ", account: "my.1password.com" },
        new Set(),
        { mode: "add" },
      ),
    ).toEqual(
      Result.succeed({
        id: "1password",
        config: {
          kind: "one_password",
          label: "1Password!",
          config: { account: "my.1password.com" },
        },
      }),
    );

    const blocked = secretProviderFromDraft(
      { kind: "one_password", name: "1Password", account: "--help" },
      new Set(["1password"]),
      { mode: "add" },
    );
    expect(Result.isFailure(blocked) && Object.keys(blocked.failure).toSorted()).toEqual([
      "account",
      "name",
    ]);
  });

  it("adds a Bitwarden provider without an account", () => {
    expect(
      secretProviderFromDraft(
        { kind: "bitwarden_secrets_manager", name: "CI secrets", account: "" },
        new Set(),
        { mode: "add" },
      ),
    ).toEqual(
      Result.succeed({
        id: "ci-secrets",
        config: { kind: "bitwarden_secrets_manager", label: "CI secrets", config: {} },
      }),
    );
  });

  it("pre-fills the manager's name, numbered once that name is taken", () => {
    expect(defaultSecretProviderName("Bitwarden", new Set())).toBe("Bitwarden");
    expect(defaultSecretProviderName("Bitwarden", new Set(["bitwarden", "bitwarden-2"]))).toBe(
      "Bitwarden 3",
    );
  });
});
