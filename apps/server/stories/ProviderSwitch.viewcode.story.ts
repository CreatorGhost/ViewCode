import { assert, describe, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Effect from "effect/Effect";
import { Provider, Story, Thread } from "../testkit/story/Story.ts";

describe("ViewCode: access mode after a handoff", () => {
  const instance = (id: string, model: string) => ({
    instanceId: ProviderInstanceId.make(id),
    model,
  });
  const claudeModel = instance("claude", "claude-opus-5-5");
  const antigravityModel = instance("antigravity", "gemini-4-neon");
  const story = Story.make({
    name: "viewcode-mode-after-handoff",
    defaultModel: claudeModel,
    providers: {
      claude: {
        driver: "claudeAgent",
        hasPendingBackgroundWork: Effect.succeed(true),
        capabilities: {
          sessions: {
            supportsMultipleProviderThreadsPerSession: false,
            supportsRuntimeModeSwitchInSession: false,
          },
        },
      },
      antigravity: { driver: "antigravity" },
    },
  });
  const { antigravity, claude } = story.providers;
  const refused = Story.rejected(
    "OrchestratorDispatchError",
    /has an active turn/,
  );

  it.effect.each([
    { from: "auto", to: "full-access", claudeStays: true },
    { from: "auto", to: "approval-required", claudeStays: false },
  ] as const)(
    "a busy Claude session left by a handoff never refuses $from to $to (stays open: $claudeStays)",
    ({ from, to, claudeStays }) => {
      const t = Thread.ref(`mode-after-handoff-${to}`);
      return story(
        Story.when(Thread.create(t, { runtimeMode: from })),
        Story.when(Thread.send(t, "watch the deploy")),
        Story.turnStarts(t, "watch the deploy", { provider: claude }),
        // A queued handoff keeps the busy session open.
        Story.when(Thread.queue(t, "carry on", { modelSelection: antigravityModel })),
        Story.emit(Provider.turnCompleted(t)),
        Story.turnStarts(t, /carry on/, { provider: antigravity }),
        Story.emit(Provider.turnCompleted(t)),
        Story.when(Thread.setRuntimeMode(t, to)),
        Story.projection(t, (p) => {
          assert.equal(p.thread.runtimeMode, to);
          const open = p.providerSessions.some(
            ({ driver, status }) => driver === "claudeAgent" && status !== "stopped",
          );
          assert.equal(open, claudeStays);
        }),
        Story.when(Thread.send(t, "next")),
        Story.turnStarts(t, "next", { provider: antigravity }),
        Story.emit(Provider.turnCompleted(t)),
      );
    },
  );

  it.effect("the Claude session in use restarts instead of refusing the mode change", () => {
    const t = Thread.ref("mode-while-busy");
    return story(
      Story.runningTurn(t, "watch the deploy"),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.setRuntimeMode(t, "approval-required")),
      Story.projection(t, (p) => {
        assert.deepEqual(
          p.providerSessions.filter(({ status }) => status !== "stopped"),
          [],
        );
      }),
      Story.when(Thread.send(t, "next")),
      Story.turnStarts(t, "next", { provider: claude }),
      Story.emit(Provider.turnCompleted(t)),
      Story.projection(t, (p) => {
        assert.equal(p.thread.runtimeMode, "approval-required");
        assert.equal(p.runs[0]?.providerThreadId, p.runs[1]?.providerThreadId);
      }),
    );
  });

  it.effect("a mode change still refuses while a turn runs background work", () => {
    const t = Thread.ref("mode-during-turn");
    return story(
      Story.runningTurn(t, "watch the deploy"),
      Story.when(Thread.setRuntimeMode(t, "approval-required")),
      refused,
      Story.emit(Provider.turnCompleted(t)),
    );
  });
});
