import {
  USAGE_RESUME_ACTIVITY_KIND,
  type UsageResumePayload,
} from "@t3tools/contracts/agentControl";
import { CommandId, EventId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";
import { makeDrainableWorker } from "@t3tools/shared/DrainableWorker";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { ViewCodeUsageResumeEnabled } from "./UsageResumePolicy.ts";
import { ServerConfig } from "../config.ts";
import {
  UsageResumeRuntime,
  type UsageResumeEvent,
  type UsageResumeThread,
} from "./UsageResumeRuntime.ts";
import { ProviderRegistry } from "../provider/ProviderRegistry.ts";
import { DesktopTelemetryReceiver } from "../resourceTelemetry/DesktopTelemetryReceiver.ts";
import { forkParked } from "../serverActivation.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { AgentMessaging, AgentMessagingError } from "./AgentMessagingV2.ts";
import { hasSiblingAccount, pickAccountSwitch } from "./accountAutoSwitch.ts";
import {
  type RateLimitSignal,
  USAGE_RESET_MARGIN_MS,
  freshUsageWindows,
  limitKindOf,
  mergeRateLimitSignal,
  pickResetTime,
} from "./usageResetTime.ts";

/**
 * Continues a thread once its usage limit resets, or shortly after a transient
 * throttle. Schedules survive a restart as one file per thread under
 * `<stateDir>/usage-resume/`; any user turn, model switch or Cancel drops one.
 */

/** Wait past the reset so the provider has certainly cleared the window. */
export const USAGE_RESUME_DELAY_MS = USAGE_RESET_MARGIN_MS;
/** A resume is never scheduled closer than this. */
const USAGE_RESUME_MIN_DELAY_MS = 5_000;
/** Resumes attempted for one stretch of being out of usage before giving up. */
const USAGE_RESUME_MAX_ATTEMPTS = 2;
/** Limit stops in a row answered by moving to another account before waiting for the reset. */
const MAX_ACCOUNT_MOVES = 2;
/** An overdue schedule found at startup runs this long after boot. */
export const USAGE_RESUME_STARTUP_GRACE_MS = 5_000;
/** A due resume finds the thread busy: it tries again this much later. */
export const USAGE_RESUME_BUSY_RETRY_MS = 60_000;
/** Waits before each retry of a transiently throttled turn; then it stops. */
export const TRANSIENT_RETRY_DELAYS_MS = [10_000, 30_000, 60_000] as const;
/** What a resume after a usage limit reset records; phone notifications key on it. */
const USAGE_RESUME_AUTO_SUMMARY = "Trying to continue after the usage limit…";
/** A reset further away than this is more likely a misread than a limit. */
const MAX_RESET_HORIZON_MS = 14 * 24 * 60 * 60 * 1000;

const ScheduleJson = Schema.fromJsonString(
  Schema.Struct({
    resumeAt: Schema.Number,
    resetsAt: Schema.Number,
    /** Resumes (or transient retries) already attempted; carries the give-up limit across a restart. */
    attempts: Schema.Number,
    modelKey: Schema.String,
    /** A transient retry rather than a usage-limit resume; absent in older files. */
    transient: Schema.optional(Schema.Boolean),
  }),
);
type Schedule = typeof ScheduleJson.Type;
const decodeSchedule = Schema.decodeUnknownOption(ScheduleJson);
const encodeSchedule = Schema.encodeSync(ScheduleJson);

const encodePayloadKey = Schema.encodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
const modelKeyOf = (selection: ModelSelection) => `${selection.instanceId}/${selection.model}`;

type Job =
  | {
      readonly kind: "failed";
      readonly threadId: ThreadId;
      readonly error: string;
      /** The provider's own rate-limit signal seen during the turn. */
      readonly recorded: RateLimitSignal | undefined;
      /** The turn request that failed; every event of one failure shares it. */
      readonly request: string;
      readonly usageLimit?: boolean;
    }
  | { readonly kind: "ready"; readonly threadId: ThreadId; readonly runId: string | undefined }
  | { readonly kind: "user-turn"; readonly threadId: ThreadId }
  | { readonly kind: "model"; readonly threadId: ThreadId; readonly modelKey: string }
  | { readonly kind: "removed"; readonly threadId: ThreadId };

export interface UsageResumeShape {
  /** Drops the thread's schedule. False when it had none. */
  readonly cancel: (threadId: ThreadId) => Effect.Effect<boolean>;
  /** Continues the thread now, whether or not a resume was scheduled. */
  readonly resumeNow: (threadId: ThreadId) => Effect.Effect<boolean, AgentMessagingError>;
  readonly start: () => Effect.Effect<void, never, Scope.Scope>;
  readonly drain: Effect.Effect<void>;
}

export class UsageResume extends Context.Service<UsageResume, UsageResumeShape>()(
  "t3/agents/UsageResume",
) {}

const make = Effect.gen(function* () {
  const runtime = yield* UsageResumeRuntime;
  const registry = yield* ProviderRegistry;
  const settingsService = yield* ServerSettingsService;
  const messaging = yield* AgentMessaging;
  const desktop = yield* DesktopTelemetryReceiver;
  const config = yield* ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;

  const dir = path.join(config.stateDir, "usage-resume");
  const fileOf = (threadId: string) => path.join(dir, `${encodeURIComponent(threadId)}.json`);

  const schedules = new Map<string, Schedule>();
  // Usage-limit resumes attempted since the user last acted on the thread.
  const attempts = new Map<string, number>();
  // Transient retries attempted since the user last acted or a turn succeeded.
  const retries = new Map<string, number>();
  // Resume turns this service started, so they are not mistaken for the user.
  const ours = new Set<string>();
  const lastNote = new Map<string, string>();
  // The provider's own rate-limit signal seen during each thread's running turn.
  const signals = new Map<string, RateLimitSignal>();
  // The latest turn request per thread, and the one whose failure was already decided.
  const requests = new Map<string, string>();
  const decided = new Map<string, string>();
  const changed = yield* Queue.sliding<void>(1);
  let awakeHeld = false;

  const uuid = random.uuidV4().pipe(Effect.orDie);
  const now = Clock.currentTimeMillis;
  const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));
  const wake = Queue.offer(changed, undefined).pipe(Effect.asVoid);
  const warn = (message: string) =>
    Effect.catchCause((cause: Cause.Cause<unknown>) =>
      Effect.logWarning(message, { cause: Cause.pretty(cause) }),
    );

  const findThread = runtime.getThread;

  /** Tells the desktop whether to hold the no-suspend assertion. */
  const syncAwake = Effect.gen(function* () {
    const settings = yield* settingsService.getSettings;
    const want = schedules.size > 0 && settings.keepAwakeForUsageResume;
    if (want === awakeHeld) return;
    awakeHeld = want;
    yield* desktop.setKeepAwake(want);
  }).pipe(warn("failed to update the keep-awake request"));

  /** What clients show. The latest one per thread wins; identical repeats are skipped. */
  const note = Effect.fnUntraced(function* (
    threadId: ThreadId,
    payload: UsageResumePayload,
    summary: string,
  ) {
    const key = encodePayloadKey(payload);
    if (lastNote.get(threadId) === key) return;
    lastNote.set(threadId, key);
    const createdAt = iso(yield* now);
    yield* runtime
      .append({
        commandId: CommandId.make(`server:usage-resume:${yield* uuid}`),
        threadId,
        activity: {
          id: EventId.make(yield* uuid),
          tone: "info",
          kind: USAGE_RESUME_ACTIVITY_KIND,
          summary,
          payload,
          turnId: null,
          createdAt,
        },
      })
      .pipe(warn("failed to record the usage-limit resume state"));
  });

  const persist = (threadId: string, schedule: Schedule) =>
    fileSystem
      .makeDirectory(dir, { recursive: true })
      .pipe(
        Effect.andThen(fileSystem.writeFileString(fileOf(threadId), encodeSchedule(schedule))),
        warn("failed to persist the usage-limit resume schedule"),
      );
  const forget = (threadId: string) =>
    fileSystem
      .remove(fileOf(threadId), { force: true })
      .pipe(warn("failed to remove the usage-limit resume schedule"));

  /** When the limit resets: the recorded signal, else the error text, else a recent spent usage window. */
  const resolveReset = Effect.fnUntraced(function* (
    thread: UsageResumeThread,
    error: string,
    recorded: RateLimitSignal | undefined,
    nowMs: number,
  ) {
    const providers = yield* registry.getProviders;
    const instanceId = thread.providerInstanceId;
    const usage = providers.find((entry) => entry.instanceId === instanceId)?.usageLimits;
    const windows = freshUsageWindows(usage, nowMs);
    return pickResetTime({ recorded, text: error, windows, nowMs });
  });

  /** What the control stream tells clients: stopped on a limit, with a resume time when scheduled. */
  const publishState = (threadId: ThreadId, state: { readonly resumeAt?: string } | null) =>
    messaging.setUsageResume(threadId, state).pipe(warn("failed to publish the usage-limit state"));

  /** Arms a schedule and tells clients; `payload` is what the thread shows. */
  const arm = Effect.fnUntraced(function* (
    threadId: ThreadId,
    schedule: Schedule,
    payload: UsageResumePayload,
    summary: string,
  ) {
    schedules.set(threadId, schedule);
    yield* persist(threadId, schedule);
    // The control stream is about usage limits; a throttle is an ordinary failure there.
    if (!schedule.transient) yield* publishState(threadId, { resumeAt: iso(schedule.resumeAt) });
    yield* note(threadId, payload, summary);
    yield* syncAwake;
    yield* wake;
  });

  const accountName = (provider: ServerProvider) => provider.displayName ?? provider.instanceId;
  // Limit stops answered by moving account since the thread last worked; a stale reading cannot bounce it forever.
  const accountMoves = new Map<string, number>();
  /** Threads told once that their account switch waits for background work. */
  const switchWaiting = new Set<string>();
  /** The run an automatic turn started, by thread, until it ends or another turn starts. */
  const automaticRuns = new Map<string, string>();

  /**
   * The account the thread should move to when switching accounts is on, after
   * reading every account of the same provider. Only a thread still set to run
   * on the account that ran its last turn moves; a pick the user made stands.
   */
  const findAccountSwitch = Effect.fnUntraced(function* (
    thread: UsageResumeThread,
    outOfUsage: boolean,
  ) {
    const threshold = (yield* settingsService.getSettings).switchAccountAtUsagePercent;
    if (threshold === null || thread.providerInstanceId !== thread.modelSelection.instanceId) {
      return null;
    }
    const before = yield* registry.getProviders;
    if (!hasSiblingAccount(before, thread.providerInstanceId)) return null;
    const driver = before.find((p) => p.instanceId === thread.providerInstanceId)?.driver;
    yield* Effect.forEach(
      before.filter((provider) => provider.driver === driver && provider.enabled),
      (provider) => registry.refreshUsageLimits(provider.instanceId),
      { concurrency: "unbounded", discard: true },
    );
    return pickAccountSwitch({
      providers: yield* registry.getProviders,
      selection: thread.modelSelection,
      thresholdPercent: threshold,
      outOfUsage,
      nowMs: yield* now,
    });
  });

  /** A finished turn left its account near its limit: the next message goes to another one. */
  const switchBeforeLimit = Effect.fnUntraced(function* (threadId: ThreadId) {
    const thread = yield* findThread(threadId);
    if (!thread || thread.archived) return;
    const picked = yield* findAccountSwitch(thread, false);
    if (picked === null) {
      switchWaiting.delete(threadId);
      return;
    }
    // Refused while the session runs background work; the next finished turn tries again.
    const moved = yield* runtime.setModelSelection({
      threadId,
      modelSelection: picked.selection,
      commandId: CommandId.make(`server:account-switch:${yield* uuid}`),
    });
    if (!moved) {
      // Said once: a thread that always has background work is refused after every turn.
      if (switchWaiting.has(threadId)) return;
      switchWaiting.add(threadId);
      lastNote.delete(threadId);
      yield* note(
        threadId,
        { state: "resumed" },
        `${accountName(picked.from)} has used ${Math.round(picked.fromUsedPercent ?? 0)}% of its usage; this thread moves to ${accountName(picked.to)} once its background work stops.`,
      );
      // The move itself is still announced, though it records the same state.
      lastNote.delete(threadId);
      return;
    }
    switchWaiting.delete(threadId);
    yield* note(
      threadId,
      { state: "resumed" },
      `${accountName(picked.from)} has used ${Math.round(picked.fromUsedPercent ?? 0)}% of its usage; the next message goes to ${accountName(picked.to)}.`,
    );
  });

  /** The limit stopped the turn: continue on another account now. False when none can take it. */
  const continueOnAnotherAccount = Effect.fnUntraced(function* (thread: UsageResumeThread) {
    const moves = accountMoves.get(thread.id) ?? 0;
    if (moves >= MAX_ACCOUNT_MOVES) return false;
    const picked = yield* findAccountSwitch(thread, true);
    if (picked === null) return false;
    const messageId = MessageId.make(yield* uuid);
    ours.add(messageId);
    const outcome = yield* messaging
      .continueAfterLimit(thread.id, messageId, "usage", picked.selection)
      .pipe(Effect.orElseSucceed(() => "gone" as const));
    if (outcome !== "started") {
      ours.delete(messageId);
      return false;
    }
    accountMoves.set(thread.id, moves + 1);
    attempts.delete(thread.id);
    yield* publishState(thread.id, null);
    yield* note(
      thread.id,
      { state: "resumed" },
      `${accountName(picked.from)} is out of usage; continued on ${accountName(picked.to)}.`,
    );
    return true;
  });

  const handleUsageLimit = Effect.fnUntraced(function* (
    thread: UsageResumeThread,
    error: string,
    recorded: RateLimitSignal | undefined,
    nowMs: number,
  ) {
    const threadId = thread.id;
    // A child is left to its lead, as below; any other thread moves to an account with usage left.
    if (!thread.child && (yield* continueOnAnotherAccount(thread))) return;
    const resetsAt = yield* resolveReset(thread, error, recorded, nowMs);
    // A child is left to its lead, who is told when it resets (see AgentMessaging).
    // The banner still says when, and Resume now still works.
    const leftToLead = thread.child;
    if (resetsAt === null || resetsAt - nowMs > MAX_RESET_HORIZON_MS) {
      if (!leftToLead) yield* publishState(threadId, {});
      return yield* note(
        threadId,
        { state: "unknown" },
        "Out of usage; ViewCode can't tell when it resets.",
      );
    }
    const resumeAt = Math.max(resetsAt + USAGE_RESUME_DELAY_MS, nowMs + USAGE_RESUME_MIN_DELAY_MS);
    const times = { resetsAt: iso(resetsAt), resumeAt: iso(resumeAt) };
    const settings = yield* settingsService.getSettings;
    if (leftToLead || !settings.resumeAfterUsageLimit) {
      if (!leftToLead) yield* publishState(threadId, {});
      return yield* note(threadId, { state: "reset-known", ...times }, "Out of usage.");
    }
    const done = attempts.get(threadId) ?? 0;
    if (done >= USAGE_RESUME_MAX_ATTEMPTS) {
      attempts.delete(threadId);
      yield* publishState(threadId, {});
      return yield* note(
        threadId,
        { state: "gave-up", ...times },
        "Out of usage; automatic resume stopped after two tries.",
      );
    }
    yield* arm(
      threadId,
      { resumeAt, resetsAt, attempts: done, modelKey: modelKeyOf(thread.modelSelection) },
      { state: "scheduled", ...times },
      "Out of usage; resumes automatically.",
    );
  });

  /** A server or proxy throttled the turn: retry it shortly, a few times, then leave it to the user. */
  const handleTransient = Effect.fnUntraced(function* (
    thread: UsageResumeThread,
    retryAt: number | null,
    nowMs: number,
  ) {
    const threadId = thread.id;
    if (thread.child) return;
    const settings = yield* settingsService.getSettings;
    if (!settings.resumeAfterUsageLimit) return;
    const done = retries.get(threadId) ?? 0;
    const delay = TRANSIENT_RETRY_DELAYS_MS[done];
    if (delay === undefined) {
      retries.delete(threadId);
      return yield* note(
        threadId,
        { state: "cancelled" },
        `Still rate limited after ${TRANSIENT_RETRY_DELAYS_MS.length} retries; send a message to try again.`,
      );
    }
    const resumeAt = Math.max(nowMs + delay, retryAt ?? 0);
    yield* arm(
      threadId,
      {
        resumeAt,
        resetsAt: resumeAt,
        attempts: done,
        modelKey: modelKeyOf(thread.modelSelection),
        transient: true,
      },
      { state: "rate-limited", resumeAt: iso(resumeAt) },
      "Rate limited by the server; retrying automatically.",
    );
  });

  const handleFailure = Effect.fnUntraced(function* (job: Extract<Job, { kind: "failed" }>) {
    const { threadId } = job;
    // A Claude failure arrives as several events (runtime error, turn end, a
    // later idle); the first decides and the rest are the same failure.
    if (decided.get(threadId) === job.request) return;
    decided.set(threadId, job.request);
    if (schedules.has(threadId)) return;
    const thread = yield* findThread(threadId);
    if (!thread || thread.archived) return;
    const nowMs = yield* now;
    const kind = job.usageLimit
      ? { kind: "usage" as const }
      : limitKindOf(job.error, nowMs, job.recorded);
    if (kind === null) return;
    if (kind.kind === "transient") return yield* handleTransient(thread, kind.retryAt, nowMs);
    retries.delete(threadId);
    yield* handleUsageLimit(thread, job.error, job.recorded, nowMs);
  });

  /** Removes the schedule and forgets the attempt counts; says so unless silent. */
  const drop = Effect.fnUntraced(function* (threadId: ThreadId, silent: boolean) {
    attempts.delete(threadId);
    retries.delete(threadId);
    const schedule = schedules.get(threadId);
    schedules.delete(threadId);
    yield* publishState(threadId, null);
    if (schedule) {
      yield* forget(threadId);
      yield* syncAwake;
      yield* wake;
    }
    if (silent) {
      lastNote.delete(threadId);
    } else if (schedule) {
      yield* note(threadId, { state: "cancelled" }, "Automatic resume cancelled.");
    } else {
      lastNote.delete(threadId);
    }
    return schedule !== undefined;
  });

  /**
   * Continues the thread. The schedule is taken out first, so the continued
   * turn's own failure is decided afresh and counted against the attempts; it
   * is put back when nothing started. The "resumed" note only follows a turn
   * that did start.
   */
  const fire = Effect.fnUntraced(function* (threadId: ThreadId, manual: boolean) {
    const schedule = schedules.get(threadId);
    const transient = schedule?.transient === true;
    const counted = { attempts: attempts.get(threadId), retries: retries.get(threadId) };
    schedules.delete(threadId);
    const done = schedule?.attempts ?? 0;
    if (manual) {
      attempts.delete(threadId);
      retries.delete(threadId);
    } else if (transient) {
      retries.set(threadId, done + 1);
    } else {
      attempts.set(threadId, done + 1);
    }
    if (schedule) yield* forget(threadId);
    /** Nothing started: the counts and the schedule are as they were. */
    const restore = Effect.fnUntraced(function* () {
      for (const [map, value] of [
        [attempts, counted.attempts],
        [retries, counted.retries],
      ] as const) {
        if (value === undefined) map.delete(threadId);
        else map.set(threadId, value);
      }
      if (schedule) {
        schedules.set(threadId, schedule);
        yield* persist(threadId, schedule);
      }
    });

    const messageId = MessageId.make(yield* uuid);
    ours.add(messageId);
    const outcome = yield* messaging
      .continueAfterLimit(threadId, messageId, transient ? "transient" : "usage")
      .pipe(
        Effect.tapError(() =>
          Effect.gen(function* () {
            ours.delete(messageId);
            yield* restore();
            // A due resume that cannot even be sent is dropped, not retried on every change.
            if (!manual && schedule) yield* drop(threadId, false);
          }),
        ),
      );
    if (outcome !== "started") {
      ours.delete(messageId);
      yield* restore();
      // Resume now leaves any schedule as it was.
      if (manual || !schedule) return false;
      if (outcome !== "busy") {
        // Archived, deleted or stopped by the user: nothing should run.
        yield* drop(threadId, outcome === "gone");
        return false;
      }
      // Busy with other work: try again shortly rather than show a time that has passed.
      const resumeAt = (yield* now) + USAGE_RESUME_BUSY_RETRY_MS;
      yield* arm(
        threadId,
        { ...schedule, resumeAt },
        transient
          ? { state: "rate-limited", resumeAt: iso(resumeAt) }
          : { state: "scheduled", resetsAt: iso(schedule.resetsAt), resumeAt: iso(resumeAt) },
        "The thread is busy; resuming a little later.",
      );
      return false;
    }
    yield* publishState(threadId, null);
    yield* note(
      threadId,
      { state: "resumed" },
      manual
        ? "Resumed by you."
        : transient
          ? "Retrying after the rate limit…"
          : USAGE_RESUME_AUTO_SUMMARY,
    );
    if (schedule) yield* syncAwake;
    return true;
  });

  const handleJob = Effect.fnUntraced(function* (job: Job) {
    switch (job.kind) {
      case "failed":
        return yield* handleFailure(job);
      case "ready":
        if (schedules.has(job.threadId)) {
          // A pending resume is not undone by an idle report; only a user action drops it, or
          // an automatic turn (a child's result, a merge wake) that started after the limit and
          // finished: the thread is running again, and the resume would only spend a second turn.
          if (job.runId === undefined || automaticRuns.get(job.threadId) !== job.runId) return;
          yield* drop(job.threadId, true);
          yield* note(
            job.threadId,
            { state: "resumed" },
            "Running again after the limit; the scheduled resume is no longer needed.",
          );
        }
        automaticRuns.delete(job.threadId);
        attempts.delete(job.threadId);
        retries.delete(job.threadId);
        yield* publishState(job.threadId, null);
        accountMoves.delete(job.threadId);
        yield* switchBeforeLimit(job.threadId);
        return;
      case "user-turn":
        accountMoves.delete(job.threadId);
        yield* drop(job.threadId, false);
        return;
      case "model": {
        const schedule = schedules.get(job.threadId);
        if (schedule && schedule.modelKey !== job.modelKey) yield* drop(job.threadId, false);
        return;
      }
      case "removed":
        // Archived or deleted: nothing runs in it, and keep-awake is released.
        yield* drop(job.threadId, true);
        decided.delete(job.threadId);
        switchWaiting.delete(job.threadId);
        automaticRuns.delete(job.threadId);
        requests.delete(job.threadId);
        signals.delete(job.threadId);
        return;
    }
  });

  const worker = yield* makeDrainableWorker((job: Job) =>
    handleJob(job).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("usage resume failed to handle a thread event", {
          threadId: job.threadId,
          kind: job.kind,
          cause: Cause.pretty(cause),
        }),
      ),
    ),
  );

  const processEvent = (event: UsageResumeEvent) =>
    Effect.suspend(() => {
      switch (event.type) {
        case "failed":
          automaticRuns.delete(event.threadId);
          return worker.enqueue({
            kind: "failed",
            threadId: event.threadId,
            error: event.error,
            recorded: event.recorded ?? signals.get(event.threadId),
            request: event.request ?? requests.get(event.threadId) ?? "",
            ...(event.usageLimit === undefined ? {} : { usageLimit: event.usageLimit }),
          });
        case "signal": {
          const signal = mergeRateLimitSignal(signals.get(event.threadId), event.detail);
          if (signal !== undefined) signals.set(event.threadId, signal);
          return Effect.void;
        }
        case "ready":
          return worker.enqueue({ kind: "ready", threadId: event.threadId, runId: event.runId });
        case "turn-start": {
          signals.delete(event.threadId);
          requests.set(event.threadId, event.messageId);
          automaticRuns.delete(event.threadId);
          if (ours.delete(event.messageId)) return Effect.void;
          // Only the user's own message takes the thread back; a child's result or a merge wake
          // on a limited thread must not cancel its resume unless that turn then finishes.
          if (event.automatic) {
            if (event.runId !== undefined) automaticRuns.set(event.threadId, event.runId);
            return Effect.void;
          }
          return worker.enqueue({ kind: "user-turn", threadId: event.threadId });
        }
        case "model":
          return worker.enqueue({
            kind: "model",
            threadId: event.threadId,
            modelKey: modelKeyOf(event.modelSelection),
          });
        case "removed":
          return worker.enqueue({ kind: "removed", threadId: event.threadId });
      }
    });

  /** Runs what is due, then sleeps until the earliest schedule or a change. */
  const timerLoop = Effect.gen(function* () {
    while (true) {
      const nowMs = yield* now;
      let next: number | null = null;
      // Firing may reinsert a busy schedule; each timer pass visits the initial set once.
      const pending = Array.from(schedules);
      for (const [threadId, schedule] of pending) {
        if (schedule.resumeAt <= nowMs) {
          yield* fire(ThreadId.make(threadId), false).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("usage resume failed to continue a thread", {
                threadId,
                cause: Cause.pretty(cause),
              }),
            ),
          );
        } else if (next === null || schedule.resumeAt < next) {
          next = schedule.resumeAt;
        }
      }
      // A schedule pushed back while firing woke `changed`, so it is seen next round.
      if (next === null) {
        yield* Queue.take(changed);
      } else {
        // One sleep to the earliest resume, cut short when the schedule set changes.
        yield* Effect.raceFirst(Queue.take(changed), Effect.sleep(Duration.millis(next - nowMs)));
      }
    }
  });

  const load = Effect.gen(function* () {
    const entries = yield* fileSystem.readDirectory(dir).pipe(Effect.orElseSucceed(() => []));
    const nowMs = yield* now;
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      const text = yield* fileSystem
        .readFileString(path.join(dir, entry))
        .pipe(Effect.orElseSucceed(() => ""));
      const decoded = decodeSchedule(text);
      if (Option.isNone(decoded)) continue;
      const threadId = decodeURIComponent(entry.slice(0, -".json".length));
      const schedule = decoded.value;
      // Overdue after downtime: run shortly after startup, not in the boot burst.
      schedules.set(threadId, {
        ...schedule,
        resumeAt: Math.max(schedule.resumeAt, nowMs + USAGE_RESUME_STARTUP_GRACE_MS),
      });
      (schedule.transient ? retries : attempts).set(threadId, schedule.attempts);
      if (!schedule.transient) {
        yield* publishState(ThreadId.make(threadId), { resumeAt: iso(schedule.resumeAt) });
      }
    }
  }).pipe(warn("failed to load usage-limit resume schedules"));

  const start: UsageResumeShape["start"] = Effect.fn("UsageResume.start")(function* () {
    if (!(yield* ViewCodeUsageResumeEnabled)) return;
    yield* load;
    const settingsChanges = yield* settingsService.subscribeChanges;
    const events = yield* runtime.events;
    yield* syncAwake;
    yield* forkParked(
      Effect.all(
        [
          Stream.runForEach(events, processEvent),
          Stream.runForEach(settingsChanges, () => syncAwake),
          timerLoop,
        ],
        { concurrency: "unbounded", discard: true },
      ),
    );
    yield* wake;
  });

  return {
    cancel: (threadId) => drop(threadId, false),
    resumeNow: (threadId) => fire(threadId, true),
    start,
    drain: worker.drain,
  } satisfies UsageResumeShape;
});

export const layer = Layer.effect(UsageResume, make);
