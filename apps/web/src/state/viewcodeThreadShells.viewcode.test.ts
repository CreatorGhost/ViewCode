import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../test-fixtures";
import { presentViewCodeThreadShells } from "./viewcodeThreadShells";

describe("presentViewCodeThreadShells", () => {
  it("keeps unchanged threads' objects when another thread changes", () => {
    const first = makeThreadFixture();
    const second = makeThreadFixture();
    const before = presentViewCodeThreadShells([first, second]);

    const changed = presentThreadShell(second.environmentId, {
      ...second.source,
      updatedAt: DateTime.makeUnsafe("2030-01-01T00:00:00.000Z"),
    });
    const after = presentViewCodeThreadShells([first, changed]);

    expect(after[0]).toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
    expect(after[1]?.source).toBe(changed.source);
  });

  it("returns the same list for the same source list", () => {
    const threads = [makeThreadFixture()];
    expect(presentViewCodeThreadShells(threads)).toBe(presentViewCodeThreadShells(threads));
  });
});
