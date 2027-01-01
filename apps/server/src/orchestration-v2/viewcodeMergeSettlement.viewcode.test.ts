/**
 * ViewCode guard: a merged pull request hands the thread back to its agent instead of settling it
 * (`viewcodeMergeSettlement.ts`). A merge used to settle the thread while the agent's own next
 * steps (re-run, deploy, verify) were still waiting for that merge.
 */
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { CommandId, EventId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { it as effectIt } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import { describe, expect, it } from "vite-plus/test";

import { makeMcpTestBaseLayer } from "../../testkit/McpToolkitSupport.ts";
import {
  gitManagerTestLayer,
  pullRequestServiceTestLayer,
} from "../../testkit/PullRequestFixtures.ts";
import * as AgentPause from "../agents/AgentPause.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as PendingSettleScripts from "./PendingSettleScripts.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ThreadSettlementService from "./ThreadSettlementService.ts";
import {
  MERGE_WAKE_WINDOW_MS,
  mergeSettlementStep,
  mergeWakeAllowed,
} from "./viewcodeMergeSettlement.ts";

const NOW_MS = Date.parse("2026-11-04T12:00:00.000Z");
const MINUTE_MS = 60 * 1_000;
const at = (offsetMs: number) => DateTime.makeUnsafe(NOW_MS + offsetMs);

/** An idle thread the user last wrote to two hours ago: only the fields settlement reads. */
function idleThread(latestRunCompletedAt: DateTime.Utc | null) {
  return {
    id: ThreadId.make("thread-1"),
    createdAt: at(-3 * 60 * MINUTE_MS),
    updatedAt: at(-60 * MINUTE_MS),
    archivedAt: null,
    settledOverride: null,
    pinnedAt: null,
    autoSettleDisabledAt: null,
    snoozedUntil: null,
    snoozedAt: null,
    pendingRuntimeRequest: null,
    activityRunStatus: null,
    activityRunStartedAt: null,
    pendingBackgroundTasks: [],
    pullRequests: [],
    linkedPullRequest: null,
    branchPullRequest: null,
    latestRunId: null,
    latestRunRequestedAt: null,
    latestRunStartedAt: null,
    latestRunCompletedAt,
    latestUserMessageAt: at(-2 * 60 * MINUTE_MS),
    latestUserAuthoredMessageAt: at(-2 * 60 * MINUTE_MS),
    lastSnoozeWakeAt: null,
    status: "completed",
  } as unknown as ProjectionStore.ProjectionSettlementCandidate;
}

const decide = (latestRunCompletedAt: DateTime.Utc | null, mergedAtOffsetMs: number) =>
  ThreadSettlementService.resolveAutoSettlementDecision({
    thread: idleThread(latestRunCompletedAt),
    pullRequest: { state: "merged", mergedAt: DateTime.formatIso(at(mergedAtOffsetMs)) },
    nowMs: NOW_MS,
    autoSettleAfterDays: null,
    autoSettleOnMerge: true,
  });

describe("a merged pull request hands the thread back to its agent (ViewCode)", () => {
  it("wakes the agent when no run has ended since the merge", () => {
    expect(decide(at(-90 * MINUTE_MS), -60 * MINUTE_MS)).toEqual({
      kind: "wake-for-merge",
      mergedAtMs: NOW_MS - 60 * MINUTE_MS,
    });
  });

  it("settles once a run has ended after the merge", () => {
    expect(decide(at(-30 * MINUTE_MS), -60 * MINUTE_MS)).toEqual({
      kind: "settle",
      at: at(-30 * MINUTE_MS),
    });
  });

  it("settles a merge older than the wake window as before, so an update wakes no old threads", () => {
    expect(
      mergeSettlementStep({
        mergedAtMs: NOW_MS - MERGE_WAKE_WINDOW_MS - 1,
        latestRunCompletedAtMs: null,
        nowMs: NOW_MS,
      }),
    ).toBe("settle");
  });

  it("does not wake a thread the user stopped or snoozed, or one out of usage", () => {
    const idle = { status: "completed" };
    expect(mergeWakeAllowed(idle, false)).toBe(true);
    expect(mergeWakeAllowed(idle, true)).toBe(false);
    expect(mergeWakeAllowed({ status: "interrupted" }, false)).toBe(false);
    expect(mergeWakeAllowed({ ...idle, latestRunStopRequested: true }, false)).toBe(false);
    expect(mergeWakeAllowed({ status: "failed", lastErrorClass: "usage_limit" }, false)).toBe(
      false,
    );
    expect(
      mergeWakeAllowed({ status: "failed", usageLimitResetAt: "2026-11-04T13:00:00.000Z" }, false),
    ).toBe(false);
    const limited = {
      ...idle,
      latestRunId: "run-limited",
      limitRecovery: { runId: "run-limited" },
    };
    expect(mergeWakeAllowed(limited, false)).toBe(false);
    // The recovery stays on the thread after it has run again; that thread is not out of usage.
    expect(mergeWakeAllowed({ ...limited, latestRunId: "run-after" }, false)).toBe(true);
  });
});

const old = at(-10 * 24 * 60 * MINUTE_MS);
const mergedAt = DateTime.formatIso(at(-60 * MINUTE_MS));
const pullRequest = {
  host: "github.com",
  repository: "owner/repository",
  number: 42,
  url: "https://github.com/owner/repository/pull/42",
  source: "manual" as const,
  linkedAt: DateTime.formatIso(old),
  snapshot: {
    state: "merged" as const,
    title: "Branch change",
    headBranch: "feature",
    baseBranch: "main",
    isDraft: false,
    updatedAt: mergedAt,
    syncedAt: mergedAt,
    mergedAt,
  },
  stack: null,
};

/** One sweep over two idle threads whose pull request merged an hour ago; `paused` is paused. */
const sweepMergedThreads = () =>
  Effect.gen(function* () {
    const projects = yield* ProjectService.ProjectService;
    const store = yield* ProjectionStore.ProjectionStoreV2;
    const fs = yield* FileSystem.FileSystem;
    const projectId = ProjectId.make("project:merge-wake");
    yield* projects.create({
      projectId,
      commandId: CommandId.make("merge-wake:project"),
      title: "Fork",
      workspaceRoot: yield* fs.makeTempDirectoryScoped(),
    });
    const providerInstanceId = ProviderInstanceId.make("codex");
    const create = Effect.fn(function* (name: string) {
      const threadId = ThreadId.make(`thread:merge-wake:${name}`);
      yield* store.apply({
        id: EventId.make(`event:${threadId}`),
        type: "thread.created",
        threadId,
        occurredAt: old,
        payload: {
          createdBy: "user",
          creationSource: "web",
          id: threadId,
          projectId,
          title: name,
          providerInstanceId,
          modelSelection: { instanceId: providerInstanceId, model: "test-model" },
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: "feature",
          worktreePath: null,
          activeProviderThreadId: null,
          lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
          forkedFrom: null,
          createdAt: old,
          updatedAt: old,
          archivedAt: null,
          settledOverride: null,
          settledAt: null,
          lastVisitedAt: null,
          deletedAt: null,
          pullRequests: [pullRequest],
        },
      });
      return threadId;
    });
    const free = yield* create("free");
    const paused = yield* create("paused");
    (yield* AgentPause.AgentPause).add(paused);
    // No provider runs here, so the wake is read off the command the sweep sends.
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const woken: Array<string> = [];
    const service = yield* ThreadSettlementService.make.pipe(
      Effect.provideService(Orchestrator.OrchestratorV2, {
        ...orchestrator,
        dispatch: (command) => {
          if (command.type !== "message.dispatch") return orchestrator.dispatch(command);
          woken.push(`${command.threadId} ${command.commandId}`);
          return Effect.succeed({ sequence: 0 } as never);
        },
      }),
    );
    yield* service.start();
    // Lets the first sweep, which start() forks, begin; drain then waits for it.
    yield* TestClock.adjust("1 second");
    yield* service.drain;
    return { free, paused, woken };
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        PendingSettleScripts.layer,
        AgentPause.layer,
        pullRequestServiceTestLayer(),
        gitManagerTestLayer({}),
      ).pipe(
        Layer.provideMerge(
          makeMcpTestBaseLayer({
            settings: { sidebarAutoSettleOnMerge: true, sidebarAutoSettleAfterDays: 30 },
          }),
        ),
      ),
    ),
  );

describe("the merge wake goes through the settlement sweep (ViewCode)", () => {
  effectIt.effect("wakes an idle thread, and leaves one paused with the agent Stop control", () =>
    Effect.gen(function* () {
      // Before the layers start: moving a running server's clock replays every timer since 1970.
      yield* TestClock.setTime(NOW_MS);
      const { free, woken } = yield* sweepMergedThreads();
      expect(woken).toEqual([`${free} server:merge-wake:${free}:${NOW_MS - 60 * MINUTE_MS}`]);
    }),
  );
});
