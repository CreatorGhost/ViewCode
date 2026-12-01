import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { RPC_STREAM_CHUNK_MAX_BYTES } from "./rpcChunkBudget.ts";
import { budgetRpcStream } from "./rpcInitialItems.ts";

// ViewCode guard: each array a stream emits is one WebSocket message. A phone
// that stalls lets terminal output pile up, and the pile used to go out whole.

const messageSizes = <A>(stream: Stream.Stream<A>) =>
  stream.pipe(
    Stream.chunks,
    Stream.runCollect,
    Effect.map((messages) =>
      messages.map((message) => ({
        items: message.length,
        bytes: Buffer.byteLength(JSON.stringify(message)),
      })),
    ),
  );

describe("budgetRpcStream", () => {
  it.effect("sends a backlog as several messages, each within the budget, in order", () =>
    Effect.gen(function* () {
      const backlog = Array.from({ length: 40 }, (_, index) => ({
        index,
        data: "x".repeat(100_000),
      }));
      const budgeted = budgetRpcStream(Stream.fromArrays(backlog));

      const sizes = yield* messageSizes(budgeted);
      expect(sizes.length).toBeGreaterThan(1);
      expect(Math.max(...sizes.map((size) => size.bytes))).toBeLessThanOrEqual(
        RPC_STREAM_CHUNK_MAX_BYTES + 1_024,
      );
      const delivered = yield* Stream.runCollect(budgeted);
      expect(delivered.map((item) => item.index)).toEqual(backlog.map((item) => item.index));
    }),
  );

  it.effect("leaves small batches and single items as they were emitted", () =>
    Effect.gen(function* () {
      const sizes = yield* messageSizes(
        budgetRpcStream(Stream.fromArrays([{ a: 1 }, { a: 2 }], [{ a: 3 }])),
      );
      expect(sizes.map((size) => size.items)).toEqual([2, 1]);
    }),
  );

  it.effect("passes failures through", () =>
    Effect.gen(function* () {
      const exit = yield* Stream.runCollect(
        budgetRpcStream(Stream.concat(Stream.make(1), Stream.fail("boom"))),
      ).pipe(Effect.exit);
      expect(exit._tag).toBe("Failure");
    }),
  );
});
