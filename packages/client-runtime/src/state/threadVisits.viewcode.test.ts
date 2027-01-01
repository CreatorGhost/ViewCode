import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vite-plus/test";

import type { VisitThreadInput } from "../operations/commands.ts";
import { makeThreadOpenLedger } from "./threadSearch.ts";
import { createThreadVisitTracker } from "./threadVisits.ts";

// ViewCode: the phone's tracker sends before its socket is back after a wake. The failed visit
// waited for a new session and a retry throttle, and leaving the chat first threw it away, so a
// chat the user had read stayed marked Done.
function setup() {
  vi.useFakeTimers({ now: Date.UTC(2026, 0, 1) });
  const environmentId = EnvironmentId.make("env-visits-viewcode");
  const ref = { environmentId, threadId: ThreadId.make("thread-woke") };
  const visits: Array<VisitThreadInput> = [];
  const state = { online: false, attempts: 0 };
  const generation = Atom.make(1);
  const shell = Atom.make({
    environmentId,
    id: ref.threadId,
    updatedAt: "2026-01-01T00:00:10.000Z",
    lastVisitedAt: "2026-01-01T00:00:00.000Z",
    latestRun: { completedAt: "2026-01-01T00:00:10.000Z" },
  });
  const tracker = createThreadVisitTracker({
    threadOpens: makeThreadOpenLedger(),
    threadShellAtom: () => shell,
    sessionGenerationAtom: () => generation,
    visit: {
      label: "viewcode-visit",
      run: (_registry, value) =>
        Effect.suspend(() => {
          state.attempts += 1;
          if (!state.online) return Effect.fail("disconnected");
          visits.push(value.input);
          return Effect.void;
        }),
    },
  });
  const registry = AtomRegistry.make();
  return {
    state,
    visits,
    mount: () => registry.mount(tracker(ref)),
    reconnect: () => {
      state.online = true;
      registry.set(generation, registry.get(generation) + 1);
    },
    expected: { threadId: ref.threadId, visitedAt: "2026-01-01T00:00:10.000Z", opened: true },
    [Symbol.dispose]: () => vi.useRealTimers(),
  };
}

it("sends a failed visit on leaving when the session came back during the retry hold", async () => {
  using t = setup();
  const leave = t.mount();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.state.attempts).toBe(1);

  t.reconnect();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(t.visits).toEqual([]);
  leave();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.visits).toEqual([t.expected]);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(t.state.attempts).toBe(2);
});

it("keeps a failed visit of a chat the user has left and sends it on the next session", async () => {
  using t = setup();
  const leave = t.mount();
  await vi.advanceTimersByTimeAsync(0);
  leave();
  await vi.advanceTimersByTimeAsync(0);

  t.reconnect();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.visits).toEqual([t.expected]);
});
