/**
 * ViewCode: agy restarts after its lost-checkpoint error. Two such failures in a row on one native
 * session mean the stored session broke, so the next turn opens a new one with a full handoff.
 */
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";

import { isAntigravityLostCheckpointError } from "../provider/acp/AntigravityPromptFailure.ts";

type Run = Pick<
  OrchestrationV2ThreadProjection["runs"][number],
  "id" | "ordinal" | "status" | "providerThreadId" | "activeAttemptId" | "rootNodeId"
>;
type Attempt = Pick<OrchestrationV2ThreadProjection["attempts"][number], "id" | "nativeThreadId">;

const ANTIGRAVITY_DRIVER = "antigravity";
const ANTIGRAVITY_SESSION_LOST_CODE = "provider_session_lost";

const isAntigravityLostSessionFailure = (failure: {
  readonly code: string | null;
  readonly message: string;
}): boolean =>
  failure.code === ANTIGRAVITY_SESSION_LOST_CODE ||
  isAntigravityLostCheckpointError(failure.message);

/**
 * The two turns before `runOrdinal` on this provider thread, when both failed on the native
 * session about to be resumed. Anything else (another driver, a turn in between that worked or
 * was stopped, a turn on an earlier native session) means resume as usual.
 */
export function antigravityStuckSessionRuns<R extends Run>(input: {
  readonly driver: string;
  readonly providerThreadId: string;
  readonly nativeThreadId: string | null | undefined;
  readonly runOrdinal: number;
  readonly runs: ReadonlyArray<R>;
  readonly attempts: ReadonlyArray<Attempt>;
}): readonly [R, R] | undefined {
  if (input.driver !== ANTIGRAVITY_DRIVER || input.nativeThreadId == null) return undefined;
  const earlier = input.runs
    .filter(
      (run) => run.providerThreadId === input.providerThreadId && run.ordinal < input.runOrdinal,
    )
    .toSorted((left, right) => right.ordinal - left.ordinal);
  const [last, beforeLast] = earlier;
  if (last === undefined || beforeLast === undefined) return undefined;
  const failedOnThisSession = (run: R) =>
    run.status === "failed" &&
    run.activeAttemptId !== null &&
    input.attempts.find((attempt) => attempt.id === run.activeAttemptId)?.nativeThreadId ===
      input.nativeThreadId;
  return failedOnThisSession(last) && failedOnThisSession(beforeLast)
    ? [beforeLast, last]
    : undefined;
}

/** True when both runs ended with the lost-checkpoint error, given each run's error items. */
export function antigravitySessionIsStuck(
  failuresByRun: ReadonlyArray<
    ReadonlyArray<{ readonly code: string | null; readonly message: string }>
  >,
): boolean {
  return (
    failuresByRun.length === 2 &&
    failuresByRun.every((failures) => failures.some(isAntigravityLostSessionFailure))
  );
}
