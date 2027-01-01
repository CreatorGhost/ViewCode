import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../test-fixtures";
import { dropMovedThreadCopies, presentViewCodeThreadShells } from "./viewcodeThreadShells";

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

describe("dropMovedThreadCopies", () => {
  const studio = EnvironmentId.make("studio");
  const laptop = EnvironmentId.make("laptop");
  const copy = {
    ...makeThreadFixture({ environmentId: studio, id: ThreadId.make("chat") }),
    handoff: { state: "departed", environmentId: laptop, threadId: ThreadId.make("chat-moved") },
  } as ReturnType<typeof makeThreadFixture>;
  const continuation = makeThreadFixture({
    environmentId: laptop,
    id: ThreadId.make("chat-moved"),
  });
  const other = makeThreadFixture({ environmentId: studio, id: ThreadId.make("other") });

  it("lists a moved chat once when both computers are connected", () => {
    expect(dropMovedThreadCopies([copy, continuation, other])).toEqual([continuation, other]);
  });

  it("keeps the copy while the computer it moved to is not listed", () => {
    const threads = [copy, other];
    expect(dropMovedThreadCopies(threads)).toBe(threads);
  });
});
