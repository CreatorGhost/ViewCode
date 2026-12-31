import { assert } from "@effect/vitest";
import type { ProviderReplayTranscript } from "@t3tools/contracts/orchestrationV2";

import type { OrchestratorV2ScenarioResult } from "../../OrchestratorScenario.ts";
import { MESSAGE_STEERING_INITIAL_PROMPT, MESSAGE_STEERING_STEER_PROMPT } from "../shared.ts";
import { assertNativeSteerOutput } from "./shared_output.ts";

function frameField(frame: unknown, key: string): unknown {
  return typeof frame === "object" && frame !== null ? Reflect.get(frame, key) : undefined;
}

/** Pi queues prompt streamingBehavior "steer" into the running turn without interruption or a second turn. */
export function assertPiMessageSteeringOutput(
  result: OrchestratorV2ScenarioResult,
  transcript: ProviderReplayTranscript,
) {
  const outbound = transcript.entries.flatMap((entry) =>
    entry.type === "expect_outbound" ? [entry.frame] : [],
  );
  const prompts = outbound.filter((frame) => frameField(frame, "type") === "prompt");
  assert.lengthOf(prompts, 2);
  const initialPrompt = frameField(prompts[0], "message");
  // ViewCode adds its context to the initial turn; steering reuses that turn's context.
  assert.isTrue(
    typeof initialPrompt === "string" &&
      (initialPrompt === MESSAGE_STEERING_INITIAL_PROMPT ||
        initialPrompt.endsWith(`\n\n${MESSAGE_STEERING_INITIAL_PROMPT}`)),
  );
  assert.deepEqual(
    prompts.map((frame) => frameField(frame, "streamingBehavior")),
    ["steer", "steer"],
  );
  assert.equal(frameField(prompts[1], "message"), MESSAGE_STEERING_STEER_PROMPT);
  assert.isFalse(
    outbound.some((frame) => frameField(frame, "type") === "abort"),
    "steering must not abort the running Pi turn",
  );

  assertNativeSteerOutput(result, transcript);
}
