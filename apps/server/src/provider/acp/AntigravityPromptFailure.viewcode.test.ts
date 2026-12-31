import { assert, it } from "@effect/vitest";

import {
  antigravityPromptFailure,
  isAntigravityLostCheckpointError,
} from "./AntigravityPromptFailure.ts";

// ViewCode guard: agy repeats this error on every later prompt, so the adapter must replace the
// process and tell the user in plain words what happened.
it("treats agy's lost checkpoint as a reason to replace the process", () => {
  const lost = {
    _tag: "AcpRequestError",
    code: -32603,
    errorMessage: "Agent execution error: could not find doneCh for checkpoint",
  };
  assert.isTrue(isAntigravityLostCheckpointError(lost));
  assert.isTrue(
    isAntigravityLostCheckpointError({
      errorMessage: "Internal error",
      data: { details: "Agent execution error: could not find doneCh for checkpoint" },
    }),
  );
  assert.isFalse(isAntigravityLostCheckpointError({ errorMessage: "Rate limit reached" }));
  assert.isFalse(isAntigravityLostCheckpointError(undefined));

  const failure = antigravityPromptFailure(lost);
  assert.strictEqual(failure?.code, "provider_session_lost");
  assert.include(failure?.message ?? "", "Send your message again");
  assert.include(failure?.message ?? "", "fresh Antigravity session with this chat's history");
  assert.notInclude(failure?.message ?? "", "doneCh");
  assert.isUndefined(antigravityPromptFailure({ errorMessage: "Rate limit reached" }));
});
