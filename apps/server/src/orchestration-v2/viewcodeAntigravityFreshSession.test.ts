import { NodeId, ProviderThreadId, RunAttemptId, RunId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  antigravitySessionIsStuck,
  antigravityStuckSessionRuns,
} from "./viewcodeAntigravityFreshSession.ts";

const providerThreadId = ProviderThreadId.make("provider-thread");
const lost = { code: "provider_session_lost", message: "Antigravity lost track of this turn." };
const other = { code: "rate_limited", message: "Rate limit reached" };

type Turn = {
  readonly status: "failed" | "completed" | "interrupted" | "cancelled" | "rolled_back";
  readonly native?: string | undefined;
  readonly thread?: string;
};

/** Turns in order; the turn being started comes right after them. */
function decide(
  turns: ReadonlyArray<Turn>,
  overrides?: { driver?: string; native?: string | null },
) {
  const runs = turns.map((turn, index) => ({
    id: RunId.make(`run-${index + 1}`),
    ordinal: index + 1,
    status: turn.status,
    providerThreadId: ProviderThreadId.make(turn.thread ?? providerThreadId),
    activeAttemptId: RunAttemptId.make(`attempt-${index + 1}`),
    rootNodeId: NodeId.make(`node-${index + 1}`),
  }));
  const attempts = turns.map((turn, index) => ({
    id: RunAttemptId.make(`attempt-${index + 1}`),
    ...("native" in turn ? { nativeThreadId: turn.native } : { nativeThreadId: "session-a" }),
  }));
  return antigravityStuckSessionRuns({
    driver: overrides?.driver ?? "antigravity",
    providerThreadId,
    nativeThreadId: overrides?.native === undefined ? "session-a" : overrides.native,
    runOrdinal: turns.length + 1,
    // Newest first, to show the order of the stored rows does not matter.
    runs: runs.toReversed(),
    attempts,
  })?.map((run) => run.id);
}

describe("antigravityStuckSessionRuns", () => {
  it("names the last two turns when both failed on the session about to be resumed", () => {
    expect(decide([{ status: "completed" }, { status: "failed" }, { status: "failed" }])).toEqual([
      "run-2",
      "run-3",
    ]);
  });

  it("keeps a session after a single failure", () => {
    expect(decide([{ status: "failed" }])).toBeUndefined();
    expect(decide([{ status: "completed" }, { status: "failed" }])).toBeUndefined();
  });

  it("keeps a session when a turn between the failures worked or was stopped", () => {
    expect(decide([{ status: "failed" }, { status: "completed" }])).toBeUndefined();
    expect(decide([{ status: "failed" }, { status: "interrupted" }])).toBeUndefined();
    expect(decide([{ status: "interrupted" }, { status: "failed" }])).toBeUndefined();
    expect(decide([{ status: "failed" }, { status: "cancelled" }])).toBeUndefined();
  });

  it("does not count failures from an earlier native session, so a fresh session gets its own two tries", () => {
    const earlier = [
      { status: "failed", native: "session-old" },
      { status: "failed", native: "session-old" },
    ] as const;
    expect(decide(earlier)).toBeUndefined();
    expect(decide([...earlier, { status: "failed" }])).toBeUndefined();
    expect(decide([...earlier, { status: "failed" }, { status: "failed" }])).toEqual([
      "run-3",
      "run-4",
    ]);
  });

  it("does not count a failure whose native session was never recorded", () => {
    expect(decide([{ status: "failed", native: undefined }, { status: "failed" }])).toBeUndefined();
  });

  it("ignores turns that ran on another provider thread of the chat", () => {
    expect(
      decide([
        { status: "failed" },
        { status: "completed", thread: "other" },
        { status: "failed" },
      ]),
    ).toEqual(["run-1", "run-3"]);
    expect(decide([{ status: "failed", thread: "other" }, { status: "failed" }])).toBeUndefined();
  });

  it("never fires for another provider or a thread with no native session", () => {
    const failures = [{ status: "failed" }, { status: "failed" }] as const;
    expect(decide(failures, { driver: "codex" })).toBeUndefined();
    expect(decide(failures, { driver: "copilot" })).toBeUndefined();
    expect(decide(failures, { native: null })).toBeUndefined();
  });
});

describe("antigravitySessionIsStuck", () => {
  it("needs the lost-checkpoint error on both turns", () => {
    expect(antigravitySessionIsStuck([[lost], [lost]])).toBe(true);
    expect(antigravitySessionIsStuck([[other, lost], [lost]])).toBe(true);
    expect(antigravitySessionIsStuck([[lost], [other]])).toBe(false);
    expect(antigravitySessionIsStuck([[other], [lost]])).toBe(false);
    expect(antigravitySessionIsStuck([[lost], []])).toBe(false);
    expect(antigravitySessionIsStuck([[lost]])).toBe(false);
    expect(antigravitySessionIsStuck([])).toBe(false);
  });

  it("recognises the raw agy text when no code was stored", () => {
    const raw = {
      code: null,
      message: "Agent execution error: could not find doneCh for checkpoint",
    };
    expect(antigravitySessionIsStuck([[raw], [raw]])).toBe(true);
  });
});
