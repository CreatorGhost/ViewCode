import { describe, expect, it } from "@effect/vitest";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";

import { makeManagedProviders } from "./managedProviders.ts";

// ViewCode: a managed policy can name the fork's own providers.
describe("managed providers (ViewCode)", () => {
  it("accepts Command Code, Droid and Devin in a policy", () => {
    const commandCode = ProviderDriverKind.make("commandCode");
    const droid = ProviderDriverKind.make("droid");
    const devin = ProviderDriverKind.make("devin");
    const result = makeManagedProviders(
      {
        allowedDrivers: [commandCode, droid, devin],
        instances: {
          [commandCode]: { locked: true },
          [droid]: { locked: true },
          [devin]: { locked: true },
        },
      },
      undefined,
      "linux",
    );
    expect(result._tag).toBe("Valid");
  });
});
