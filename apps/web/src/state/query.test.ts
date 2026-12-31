import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it, vi } from "vite-plus/test";

import { environmentQueryDataAtom, formatEnvironmentQueryFailure } from "./query";

describe("formatEnvironmentQueryFailure", () => {
  it("reports nothing for a read that was only cancelled", () => {
    expect(formatEnvironmentQueryFailure(Cause.interrupt())).toBeNull();
    expect(
      formatEnvironmentQueryFailure(Cause.combine(Cause.interrupt(1), Cause.interrupt(2))),
    ).toBeNull();
  });

  it("reports the failure's own message, even alongside an interrupt", () => {
    const failure = Cause.fail(new Error("gh is not signed in"));
    expect(formatEnvironmentQueryFailure(failure)).toBe("gh is not signed in");
    expect(formatEnvironmentQueryFailure(Cause.combine(Cause.interrupt(), failure))).toBe(
      "gh is not signed in",
    );
  });

  it("falls back to a generic message when the failure has none", () => {
    expect(formatEnvironmentQueryFailure(Cause.fail("opaque"))).toBe(
      "The environment request failed.",
    );
  });
});

interface Metadata {
  readonly kind: "file" | "directory";
  readonly byteLength?: number;
}

describe("environmentQueryDataAtom", () => {
  it("holds through a refetch that brings the same data back, and passes a change on", () => {
    const loaded = AsyncResult.success<Metadata>(
      { kind: "file", byteLength: 12 },
      { timestamp: 1 },
    );
    const query = Atom.make<AsyncResult.AsyncResult<Metadata, Error>>(loaded);
    const data = environmentQueryDataAtom(query);
    expect(environmentQueryDataAtom(query)).toBe(data);

    const registry = AtomRegistry.make();
    const heard = vi.fn<(value: Metadata | null) => void>();
    const unsubscribe = registry.subscribe(data, heard);
    const first = registry.get(data);
    expect(first).toEqual({ kind: "file", byteLength: 12 });

    registry.set(query, AsyncResult.waiting(loaded));
    registry.set(query, AsyncResult.success({ kind: "file", byteLength: 12 }, { timestamp: 2 }));
    expect(registry.get(data)).toBe(first);
    expect(heard).not.toHaveBeenCalled();

    registry.set(query, AsyncResult.success({ kind: "file", byteLength: 13 }, { timestamp: 3 }));
    expect(heard).toHaveBeenCalledExactlyOnceWith({ kind: "file", byteLength: 13 });

    unsubscribe();
    registry.dispose();
  });
});
