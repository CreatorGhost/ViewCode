/**
 * ViewCode guard: data saved while Cursor could run as `cursor-agent` (removed 2026-12-31) must
 * keep loading. Settings may still hold `runtime`, and a thread may hold a CLI session id the SDK
 * cannot resume: that has to fail as an ordinary resume failure, which the turn start answers
 * with a fresh native session and a full handoff.
 */
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { CursorSettings } from "../settings.ts";
import * as CursorAgentSdk from "./CursorAgentSdk.ts";
import { CURSOR_TEST_LAYER, makeCursorRunner, openCursorHarness } from "./fakeCursorRunner.ts";

const decodeSettings = Schema.decodeSync(CursorSettings);

describe("data from the removed cursor-agent runtime (ViewCode)", () => {
  it("decodes settings that still name the runtime and its binary", () => {
    const saved = { enabled: true, runtime: "cursor-agent", binaryPath: "/opt/bin/cursor-agent" };
    assert.deepInclude(decodeSettings(saved), saved);
  });

  it.effect("fails resume of a saved CLI session as a plain resume failure", () =>
    Effect.gen(function* () {
      const sdk = makeCursorRunner();
      const opened: Array<string | undefined> = [];
      const { harness, thread } = yield* openCursorHarness({
        open: (input) => {
          if (input.operation !== "resume") return sdk.open(input);
          opened.push(input.agentId);
          return Effect.fail(
            new CursorAgentSdk.CursorAgentSdkRunnerError({
              method: "agent.resume",
              cause: new Error("Agent not found"),
            }),
          );
        },
      });
      const current = thread.currentProviderThread();
      const failure = yield* Effect.flip(
        harness.session.resumeThread({
          providerThread: {
            ...current,
            nativeThreadRef: { ...current.nativeThreadRef!, nativeId: "acp-cli-session-1" },
          },
        }),
      );
      assert.deepEqual(opened, ["acp-cli-session-1"]);
      // Thread-in-use and unknown-outcome failures keep the old session; this one must not.
      assert.equal(failure._tag, "ProviderAdapterResumeThreadError");
    }).pipe(Effect.scoped, Effect.provide(CURSOR_TEST_LAYER)),
  );
});
