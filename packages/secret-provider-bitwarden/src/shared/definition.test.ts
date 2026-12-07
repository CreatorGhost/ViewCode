import { describe, expect, it } from "@effect/vitest";

import { parseVaultReference, secretsManagerDefinition, vaultDefinition } from "./definition.ts";

describe("Bitwarden Secrets Manager definition", () => {
  it("accepts a secret id reference", () => {
    expect(secretsManagerDefinition.isReference("bws://be8e0ad8-d545-4017-a55a-b02f014d4158")).toBe(
      true,
    );
  });

  it("rejects anything that is not one secret id", () => {
    for (const reference of [
      "be8e0ad8-d545-4017-a55a-b02f014d4158",
      "bws://--help",
      "bws://be8e0ad8-d545-4017-a55a-b02f014d4158/value",
      "bw://item/password",
    ]) {
      expect(secretsManagerDefinition.isReference(reference), reference).toBe(false);
    }
  });
});

describe("Bitwarden vault definition", () => {
  it("splits an item and a field", () => {
    expect(parseVaultReference("bw://GitHub token/password")).toEqual({
      item: "GitHub token",
      field: "password",
    });
    expect(parseVaultReference("bw://16b15b89-65b3-4639-ad2a-95052a6d8f66/API key")).toEqual({
      item: "16b15b89-65b3-4639-ad2a-95052a6d8f66",
      field: "API key",
    });
  });

  it("rejects references that could read as a flag or another item", () => {
    for (const reference of [
      "bw://--session/password",
      "bw://item",
      "bw://item/password/extra",
      "bw://item/ password",
      "bw://item\n/password",
      "op://Private/OpenAI/credential",
      `bw://item/${"x".repeat(1024)}`,
    ]) {
      expect(vaultDefinition.isReference(reference), reference).toBe(false);
    }
  });
});
