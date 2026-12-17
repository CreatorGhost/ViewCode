import { msg } from "gt-react-native";
import { describe, expect, it } from "vite-plus/test";

import { m } from "./messages";

// ViewCode guard (0.1.16 merge): upstream dropped the module-level `m` for `mSource` and
// `getMessages()`; ViewCode's alerts, stores and notifications still resolve copy with it.
describe("ViewCode's message resolver (mobile)", () => {
  it("resolves a message outside React", () => {
    expect(m(msg("Try again."))).toBe("Try again.");
  });
});
