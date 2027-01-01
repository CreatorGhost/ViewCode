import {
  EventId,
  MessageId,
  RunId,
  TurnId,
  type CheckpointRef,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type {
  OrchestrationV2AppThread,
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
  OrchestrationV2RunStatus,
  OrchestrationV2ThreadProjection,
  OrchestrationV2ThreadReference,
  OrchestrationV2ThreadShell,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import type { OrchestrationThreadActivity } from "@t3tools/contracts/viewcodeActivity";
import type { ThreadGoal, ThreadKind } from "@t3tools/contracts/viewcodeThreadMetadata";
import { backgroundWorkNeedsUserAction } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { runtimeRequestNeed } from "@t3tools/shared/threadNeedsYou";
import * as DateTime from "effect/DateTime";

import { isSideChatThread } from "./state/sidechat.ts";
import { hasUnseenCompletion as hasUnseenRunCompletion } from "./state/threadStatus.ts";

export interface OrchestrationMessage {
  readonly id: MessageId;
  readonly role: "user" | "assistant" | "system" | "reasoning";
  readonly text: string;
  readonly attachments?: ReadonlyArray<ChatAttachment>;
  readonly context?: OrchestrationMessageContext | undefined;
  readonly turnId: TurnId | null;
  readonly streaming: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Copied from the thread this one was forked from: shown as history, never written here. */
  readonly inherited?: true;
  /** Speak mode "summary": what to read aloud for this reply, written after its turn ends. */
  readonly spokenSummary?: string | undefined;
  /**
   * A delegated agent's finished-task report the server delivered to this chat's agent. Its
   * `text` is the report alone (markdown); clients draw it as an agent row, never a user bubble.
   */
  readonly agentReport?: {
    readonly summary: string;
    /** The reporting agents' threads, when known; another environment's are named with it. */
    readonly agents: ReadonlyArray<OrchestrationV2ThreadReference>;
  };
}

export interface OrchestrationLatestTurn {
  readonly turnId: TurnId;
  readonly state: "running" | "interrupted" | "completed" | "error";
  readonly requestedAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly assistantMessageId: MessageId | null;
  readonly sourceProposedPlan?: { readonly threadId: ThreadId; readonly planId: string };
}

export interface OrchestrationSession {
  readonly threadId: ThreadId;
  readonly status: "idle" | "starting" | "running" | "ready" | "interrupted" | "stopped" | "error";
  readonly providerName: string | null;
  readonly providerInstanceId?: ProviderInstanceId;
  readonly runtimeMode: OrchestrationV2AppThread["runtimeMode"];
  readonly activeTurnId: TurnId | null;
  readonly lastError: string | null;
  readonly updatedAt: string;
}

export interface OrchestrationProposedPlan {
  readonly id: string;
  readonly turnId: TurnId | null;
  readonly planMarkdown: string;
  readonly implementedAt: string | null;
  readonly implementationThreadId: ThreadId | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OrchestrationCheckpointSummary {
  readonly turnId: TurnId;
  readonly checkpointTurnCount: number;
  readonly checkpointRef: CheckpointRef;
  readonly status: "ready" | "missing" | "error";
  readonly files: OrchestrationV2ThreadProjection["checkpoints"][number]["files"];
  readonly assistantMessageId: MessageId | null;
  readonly completedAt: string;
}

export interface ViewCodeThreadShell {
  readonly id: ThreadId;
  readonly projectId: OrchestrationV2AppThread["projectId"];
  readonly title: string;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: OrchestrationV2AppThread["runtimeMode"];
  readonly interactionMode: OrchestrationV2AppThread["interactionMode"];
  readonly branch: string | null;
  readonly worktreePath: string | null;
  readonly linkedPullRequest?: OrchestrationV2AppThread["linkedPullRequest"];
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  readonly branchPullRequest?: OrchestrationV2AppThread["branchPullRequest"];
  readonly latestTurn: OrchestrationLatestTurn | null;
  readonly session: OrchestrationSession | null;
  readonly latestMessagePreview?: string;
  readonly latestUserMessageAt: string | null;
  readonly hasPendingApprovals: boolean;
  readonly hasPendingUserInput: boolean;
  readonly hasActionableProposedPlan: boolean;
  readonly parentThreadId?: ThreadId | null;
  readonly kind?: ThreadKind | null;
  readonly goal?: ThreadGoal | null;
  readonly debugMode?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** When the user last opened it, on any client. Absent from servers that do not track visits. */
  readonly lastVisitedAt?: string | null;
  readonly archivedAt: string | null;
  readonly settledOverride: "settled" | "active" | null;
  readonly settledAt: string | null;
  readonly unsettledAt?: string | null;
  readonly snoozedUntil?: string | null;
  readonly snoozedAt?: string | null;
  readonly pinnedAt?: string | null;
  readonly pinOrderKey?: string | null;
  readonly activeOrderKey?: string | null;
  readonly autoSettleDisabledAt?: string | null;
  readonly titleRegeneration?: { readonly requestId: string; readonly startedAt: string } | null;
  readonly titleState?: {
    readonly source: "generated" | "manual";
    readonly version: string;
    readonly needsRefinement: boolean;
  } | null;
  readonly backgroundLiveness?: "working" | "monitoring" | null;
  /** Child threads this thread's provider session runs as subagents now (see the contract). */
  readonly runningSubagentThreadIds?: ReadonlyArray<ThreadId>;
  readonly planProgress?: {
    readonly step: string;
    readonly completedSteps: number;
    readonly totalSteps: number;
  } | null;
}

export interface ViewCodeThread extends ViewCodeThreadShell {
  readonly deletedAt: string | null;
  readonly messages: ReadonlyArray<OrchestrationMessage>;
  readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
  readonly proposedPlans: ReadonlyArray<OrchestrationProposedPlan>;
  readonly checkpoints: ReadonlyArray<OrchestrationCheckpointSummary>;
}

// These names belong to the existing ViewCode renderers, never to the wire protocol.
export type OrchestrationThread = ViewCodeThread;
export type OrchestrationThreadShell = ViewCodeThreadShell;
export interface EnvironmentThread extends ViewCodeThread {
  readonly environmentId: EnvironmentId;
  readonly projection: OrchestrationV2ThreadProjection;
}
export interface EnvironmentThreadShell extends ViewCodeThreadShell {
  readonly environmentId: EnvironmentId;
  readonly source?: OrchestrationV2ThreadShell;
}

const iso = DateTime.formatIso;
const nullableIso = (value: DateTime.Utc | null | undefined) => (value == null ? null : iso(value));
const turnId = (value: string | null) => (value === null ? null : TurnId.make(value));

function turnState(status: OrchestrationV2RunStatus): OrchestrationLatestTurn["state"] {
  switch (status) {
    case "failed":
      return "error";
    case "interrupted":
    case "cancelled":
      return "interrupted";
    case "completed":
    case "rolled_back":
      return "completed";
    default:
      return "running";
  }
}

function sessionStatus(
  status: OrchestrationV2ThreadShell["status"],
): OrchestrationSession["status"] {
  switch (status) {
    case "idle":
      return "idle";
    case "queued":
    case "preparing":
    case "starting":
      return "starting";
    case "waiting":
    case "running":
      return "running";
    case "completed":
    case "rolled_back":
      return "ready";
    case "interrupted":
      return "interrupted";
    case "cancelled":
      return "stopped";
    case "failed":
      return "error";
  }
}

/**
 * A fork is its own chat that remembers where it came from; only agents and side chats sit
 * under a parent. The server records the source as a fork's parent too, so listing by parent
 * alone hid a fork whenever its source was settled. Same rule as the web sidebar.
 */
function childParentThreadId(thread: {
  readonly parentThreadId?: ThreadId | null | undefined;
  readonly kind?: string | null | undefined;
  readonly lineage: {
    readonly parentThreadId: ThreadId | null;
    readonly relationshipToParent: string | null;
    readonly sideChat?: boolean | undefined;
  };
}): ThreadId | null {
  const { lineage } = thread;
  if (lineage.relationshipToParent === "fork" && !isSideChatThread(thread)) return null;
  return thread.parentThreadId ?? lineage.parentThreadId;
}

export function viewCodeThreadShell(thread: OrchestrationV2ThreadShell): ViewCodeThreadShell {
  const last = thread.latestRunId;
  return {
    id: thread.id,
    projectId: thread.projectId,
    title: thread.title,
    modelSelection: thread.modelSelection,
    runtimeMode: thread.runtimeMode,
    interactionMode: thread.interactionMode,
    branch: thread.branch,
    worktreePath: thread.worktreePath,
    linkedPullRequest: thread.linkedPullRequest,
    pullRequests: thread.pullRequests ?? [],
    branchPullRequest: thread.branchPullRequest,
    latestTurn:
      last === null
        ? null
        : {
            turnId: TurnId.make(last),
            state: turnState(thread.status === "idle" ? "completed" : thread.status),
            requestedAt: nullableIso(thread.latestRunRequestedAt) ?? iso(thread.createdAt),
            startedAt: nullableIso(thread.latestRunStartedAt),
            completedAt: nullableIso(thread.latestRunCompletedAt),
            assistantMessageId: null,
          },
    session:
      last === null && thread.activeProviderThreadId === null
        ? null
        : {
            threadId: thread.id,
            status: sessionStatus(thread.activityRunStatus ?? thread.status),
            providerName: null,
            providerInstanceId: thread.providerInstanceId,
            runtimeMode: thread.runtimeMode,
            activeTurnId: turnId(thread.activeRunId),
            lastError: thread.lastError ?? null,
            updatedAt: iso(thread.updatedAt),
          },
    ...(thread.latestVisibleMessage?.text
      ? { latestMessagePreview: thread.latestVisibleMessage.text }
      : {}),
    latestUserMessageAt: nullableIso(thread.latestUserMessageAt),
    hasPendingApprovals: runtimeRequestNeed(thread.pendingRuntimeRequest?.kind) === "approval",
    // Like the native shell (state/models.ts): a wait on work only the user can finish, such as a
    // sign-in link, asks for input too, though it has no question card.
    hasPendingUserInput:
      runtimeRequestNeed(thread.pendingRuntimeRequest?.kind) === "question" ||
      backgroundWorkNeedsUserAction(thread.pendingBackgroundTasks ?? []),
    hasActionableProposedPlan: thread.hasActionableProposedPlan,
    parentThreadId: childParentThreadId(thread),
    kind: thread.kind ?? null,
    goal: thread.viewcodeGoal ?? null,
    debugMode: thread.debugMode ?? false,
    createdAt: iso(thread.createdAt),
    updatedAt: iso(thread.updatedAt),
    ...(thread.lastVisitedAt === undefined
      ? {}
      : { lastVisitedAt: nullableIso(thread.lastVisitedAt) }),
    archivedAt: nullableIso(thread.archivedAt),
    settledOverride: thread.settledOverride,
    settledAt: nullableIso(thread.settledAt),
    unsettledAt: nullableIso(thread.unsettledAt),
    snoozedUntil: nullableIso(thread.snoozedUntil),
    snoozedAt: nullableIso(thread.snoozedAt),
    pinnedAt: nullableIso(thread.pinnedAt),
    pinOrderKey: thread.pinOrderKey ?? null,
    activeOrderKey: thread.activeOrderKey ?? null,
    autoSettleDisabledAt: nullableIso(thread.autoSettleDisabledAt),
    titleRegeneration:
      thread.titleRegeneration == null
        ? null
        : {
            requestId: thread.titleRegeneration.requestId,
            startedAt: iso(thread.titleRegeneration.startedAt),
          },
    backgroundLiveness: (thread.pendingBackgroundTasks ?? []).some(
      (task) => task.kind !== "monitor",
    )
      ? "working"
      : (thread.pendingBackgroundTasks ?? []).length > 0
        ? "monitoring"
        : null,
    runningSubagentThreadIds: thread.runningSubagentThreadIds ?? [],
  };
}

export function scopeThreadShell(
  environmentId: EnvironmentId,
  thread: OrchestrationV2ThreadShell,
): EnvironmentThreadShell {
  return { ...viewCodeThreadShell(thread), environmentId, source: thread };
}

/**
 * Finished since the user last opened it: web's "Done" rule (`state/threadStatus.ts`) over the
 * shell ViewCode's screens read. A stopped run and a server without visits leave no mark.
 */
export function hasUnseenCompletion(
  thread: Pick<EnvironmentThreadShell, "latestTurn" | "lastVisitedAt" | "source">,
): boolean {
  const { latestTurn } = thread;
  return hasUnseenRunCompletion({
    latestRun:
      latestTurn === null
        ? null
        : {
            runId: RunId.make(latestTurn.turnId),
            requestedAt: latestTurn.requestedAt,
            startedAt: latestTurn.startedAt,
            completedAt: latestTurn.completedAt,
            assistantMessageId: latestTurn.assistantMessageId,
            // `turnState` folds a cancelled run into "interrupted"; neither counts as finished.
            status: latestTurn.state === "interrupted" ? "interrupted" : "completed",
          },
    lastVisitedAt: thread.lastVisitedAt,
    source: thread.source,
  });
}

// A projection replaces a changed message or item and keeps the rest (see
// state/orchestrationV2Projection.ts), so each source object is converted once and an unchanged row
// keeps its identity across thread updates. Mobile's feed caches are keyed by these objects. A
// cached row also records every other input its conversion read.
const presentedMessages = new WeakMap<OrchestrationV2ConversationMessage, OrchestrationMessage>();
const presentedItemMessages = new WeakMap<
  OrchestrationV2TurnItem,
  { readonly inherited: boolean; readonly message: OrchestrationMessage }
>();
const presentedActivities = new WeakMap<
  OrchestrationV2TurnItem,
  { readonly requestPending: boolean; readonly activity: OrchestrationThreadActivity | null }
>();
const messageLists = new WeakMap<OrchestrationMessage, ReadonlyArray<OrchestrationMessage>>();
const activityLists = new WeakMap<
  OrchestrationThreadActivity,
  ReadonlyArray<OrchestrationThreadActivity>
>();

/** The list last built from the same rows in the same order, else `next`. */
function stableList<A extends object>(
  lists: WeakMap<A, ReadonlyArray<A>>,
  next: ReadonlyArray<A>,
): ReadonlyArray<A> {
  const first = next[0];
  if (first === undefined) return next;
  const previous = lists.get(first);
  if (
    previous !== undefined &&
    previous.length === next.length &&
    previous.every((row, index) => row === next[index])
  )
    return previous;
  lists.set(first, next);
  return next;
}

type NotificationTurnItem = Extract<OrchestrationV2TurnItem, { readonly type: "notification" }>;

/**
 * The task ids a server-written message reports on, or null for any other message. A question
 * wake shares the source kind but reports `updated` (the server's `isDelegatedResultItem`): its
 * text is instructions for the model, so it stays a notice.
 */
function reportedTaskIds(
  message: OrchestrationV2ConversationMessage,
): ReadonlyArray<string> | null {
  if (message.delegatedCompletion !== undefined) return message.delegatedCompletion.taskIds;
  const notification = message.notification;
  return notification?.source.kind === "delegated_task" && notification.outcome !== "updated"
    ? notification.source.taskIds
    : null;
}

const REPORT_HEADER_END = /(?::|\. Use task_status with taskId \S+ to read the result\.)$/;
// What the server puts before the results when a linked task left a question open
// (`openQuestionsText`): instructions for the model, with ids.
const OPEN_QUESTIONS_OPENING = /^(?:Delegated task \(….{4}\) left a question open\. .*\n\n)+/;

/**
 * A delegated-completion wake's report without the id-bearing line the server writes above each
 * result, older wording included (`Delegated task <id> (<title>) in child thread <id> [<status>]:`).
 * Only each reported task's header counts, in order from the first line; a look-alike line of
 * the child's own report stays as written.
 */
function delegatedReportMarkdown(
  text: string,
  taskIds: ReadonlyArray<string>,
): {
  readonly body: string;
  readonly title: string | null;
  readonly status: string | null;
} {
  const lines = text.replace(OPEN_QUESTIONS_OPENING, "").split("\n");
  const headers: Array<{ index: number; title: string | null; status: string | null }> = [];
  let from = 0;
  for (const taskId of taskIds) {
    const index = lines.findIndex(
      (line, at) =>
        at >= from &&
        // The first header opens the message; each later one follows a blank line.
        (headers.length === 0 ? at === 0 : lines[at - 1] === "") &&
        line.startsWith("Delegated task ") &&
        REPORT_HEADER_END.test(line) &&
        (line.includes(`(…${taskId.slice(-4)})`) || line.startsWith(`Delegated task ${taskId} `)),
    );
    if (index === -1) break;
    const line = lines[index]!;
    const title =
      /^Delegated task "(.*)" \[[a-z_]+\]/.exec(line)?.[1] ??
      /^Delegated task \S+ \((.*)\)(?: in child thread \S+)? (?:\[[a-z_]+\]|reached a terminal state)/.exec(
        line,
      )?.[1] ??
      null;
    const status = [...line.matchAll(/ \[([a-z_]+)\]/g)].at(-1)?.[1] ?? null;
    headers.push({ index, title, status });
    from = index + 1;
  }
  const single = taskIds.length === 1 && headers.length === 1;
  for (const { index, title, status } of headers) {
    lines[index] = single
      ? ""
      : `**${title ?? "Delegated task"}**${status === null ? "" : ` (${status})`}`;
  }
  return {
    body: lines.join("\n").trim(),
    title: single ? headers[0]!.title : null,
    status: single ? headers[0]!.status : null,
  };
}

// Parsed once per message: the adapter runs on every thread update and a report can be 16 KB.
const parsedReports = new WeakMap<
  OrchestrationV2ConversationMessage,
  ReturnType<typeof delegatedReportMarkdown>
>();
function reportOf(message: OrchestrationV2ConversationMessage) {
  let report = parsedReports.get(message);
  if (report === undefined) {
    report = delegatedReportMarkdown(message.text, reportedTaskIds(message) ?? []);
    parsedReports.set(message, report);
  }
  return report;
}

const presentedReports = new WeakMap<
  OrchestrationV2ConversationMessage,
  { readonly notice: NotificationTurnItem | undefined; readonly message: OrchestrationMessage }
>();

/** A delegated-completion wake as a report row; `notice` is its turn item, when visible. */
function reportMessageFor(
  message: OrchestrationV2ConversationMessage,
  notice: NotificationTurnItem | undefined,
): OrchestrationMessage {
  const cached = presentedReports.get(message);
  if (cached !== undefined && cached.notice === notice) return cached.message;
  const report = reportOf(message);
  const notification = notice ?? message.notification;
  const source = notification?.source;
  const childThreadId = source?.kind === "delegated_task" ? source.childThreadId : undefined;
  const presented: OrchestrationMessage = {
    id: message.id,
    role: "system",
    text: report.body,
    turnId: turnId(message.runId),
    streaming: false,
    createdAt: iso(message.createdAt),
    updatedAt: iso(message.updatedAt),
    agentReport: {
      summary:
        notice?.summary ??
        message.notification?.summary ??
        `Delegated task${report.title ? ` "${report.title}"` : ""} ${report.status?.replaceAll("_", " ") ?? "finished"}`,
      // A grouped wake, or an agent on a linked machine, is named in `threads` instead.
      agents:
        childThreadId === undefined ? (notification?.threads ?? []) : [{ threadId: childThreadId }],
    },
  };
  presentedReports.set(message, { notice, message: presented });
  return presented;
}

function messageFor(message: OrchestrationV2ConversationMessage): OrchestrationMessage {
  let presented = presentedMessages.get(message);
  if (presented === undefined) {
    presented = {
      ...message,
      turnId: turnId(message.runId),
      createdAt: iso(message.createdAt),
      updatedAt: iso(message.updatedAt),
    };
    presentedMessages.set(message, presented);
  }
  return presented;
}

type ProjectedTurnItem = OrchestrationV2ThreadProjection["visibleTurnItems"][number];

/** The message of a row that has no native message: a fork's inherited turn, or reasoning. */
function itemMessageFor(row: ProjectedTurnItem): OrchestrationMessage | null {
  const { item } = row;
  if (
    item.type !== "user_message" &&
    item.type !== "assistant_message" &&
    item.type !== "reasoning"
  )
    return null;
  const inherited = row.visibility !== "local";
  const cached = presentedItemMessages.get(item);
  if (cached !== undefined && cached.inherited === inherited) return cached.message;
  const mark = inherited ? { inherited: true as const } : {};
  const message: OrchestrationMessage =
    item.type === "reasoning"
      ? {
          ...mark,
          id: MessageId.make(`viewcode:reasoning:${item.id}`),
          role: "reasoning",
          text: item.text,
          turnId: turnId(item.runId),
          streaming: item.streaming,
          createdAt: iso(item.startedAt ?? item.updatedAt),
          updatedAt: iso(item.updatedAt),
        }
      : {
          ...mark,
          id: item.messageId,
          role: item.type === "user_message" ? "user" : "assistant",
          text: item.text,
          attachments: item.attachments ?? [],
          ...(item.type === "user_message" && item.context !== undefined
            ? { context: item.context }
            : {}),
          turnId: turnId(item.runId),
          streaming: item.type === "assistant_message" && item.streaming,
          createdAt: iso(item.startedAt ?? item.updatedAt),
          updatedAt: iso(item.updatedAt),
        };
  presentedItemMessages.set(item, { inherited, message });
  return message;
}

/**
 * A turn item web draws as a card of its own: a proposed plan, or a request the user answers in
 * the timeline (secret, link, feedback, handoff). The payload is the projected row, so phones
 * mount the same card from the same item. As plain tool rows these could not be answered, and a
 * plan was not in the feed at all.
 */
export const TURN_ITEM_CARD_ACTIVITY_KIND = "viewcode.turn-item-card";
export type TurnItemCard = ProjectedTurnItem & {
  readonly item: Extract<
    OrchestrationV2TurnItem,
    {
      readonly type:
        | "proposed_plan"
        | "secret_request"
        | "link_request"
        | "feedback_request"
        | "handoff_request";
    }
  >;
};

function isTurnItemCard(row: ProjectedTurnItem): row is TurnItemCard {
  const type = row.item.type;
  return (
    type === "proposed_plan" ||
    type === "secret_request" ||
    type === "link_request" ||
    type === "feedback_request" ||
    type === "handoff_request"
  );
}

/** The card row an activity stands for, or null for any other activity. */
export function turnItemCardOf(
  activity: Pick<OrchestrationThreadActivity, "kind" | "payload">,
): TurnItemCard | null {
  return activity.kind === TURN_ITEM_CARD_ACTIVITY_KIND ? (activity.payload as TurnItemCard) : null;
}

const presentedTurnItemCards = new WeakMap<
  OrchestrationV2TurnItem,
  {
    readonly visibility: ProjectedTurnItem["visibility"];
    readonly activity: OrchestrationThreadActivity;
  }
>();

function turnItemCardActivity(row: TurnItemCard): OrchestrationThreadActivity {
  const { item } = row;
  const cached = presentedTurnItemCards.get(item);
  if (cached !== undefined && cached.visibility === row.visibility) return cached.activity;
  const activity: OrchestrationThreadActivity = {
    id: EventId.make(`viewcode:item:${item.id}`),
    tone: "info",
    kind: TURN_ITEM_CARD_ACTIVITY_KIND,
    summary: item.title || item.type.replaceAll("_", " "),
    payload: row,
    turnId: turnId(item.runId),
    createdAt: iso(item.startedAt ?? item.updatedAt),
  };
  presentedTurnItemCards.set(item, { visibility: row.visibility, activity });
  return activity;
}

function activityFor(
  item: OrchestrationV2TurnItem,
  pendingRequestIds: ReadonlySet<string>,
): OrchestrationThreadActivity | null {
  // The pending set is the only input besides the item, and only request rows read it.
  const requestPending =
    (item.type === "approval_request" || item.type === "user_input_request") &&
    pendingRequestIds.has(item.requestId);
  const cached = presentedActivities.get(item);
  if (cached !== undefined && cached.requestPending === requestPending) return cached.activity;
  const activity = convertActivity(item, requestPending);
  presentedActivities.set(item, { requestPending, activity });
  return activity;
}

/**
 * A fork's notice. `threadId` is the chat a tap opens: the source in the fork, the fork in the
 * source. Phones draw it as a divider naming that chat, as web's fork row does.
 */
export const FORK_ACTIVITY_KIND = "viewcode.fork";
export interface ForkActivityPayload {
  readonly threadId: ThreadId;
  readonly direction: "from" | "to";
}

function forkActivity(
  id: string,
  payload: ForkActivityPayload,
  createdAt: string,
): OrchestrationThreadActivity {
  return {
    id: EventId.make(id),
    tone: "info",
    kind: FORK_ACTIVITY_KIND,
    summary: payload.direction === "from" ? "Forked from conversation" : "Conversation fork",
    payload,
    turnId: null,
    createdAt,
  };
}

// "Fork from here" on a message copies the history and leaves no fork item, so the notice is
// made from the thread's provenance. One object per thread: the feed's caches key on it.
const messageForkActivities = new Map<ThreadId, OrchestrationThreadActivity>();
function messageForkActivity(
  thread: OrchestrationV2ThreadProjection["thread"],
): OrchestrationThreadActivity | null {
  const provenance = thread.viewcodeMessageFork;
  if (provenance === undefined) return null;
  let activity = messageForkActivities.get(thread.id);
  if (activity === undefined) {
    activity = forkActivity(
      `viewcode:message-fork:${thread.id}`,
      { threadId: provenance.sourceThreadId, direction: "from" },
      iso(thread.createdAt),
    );
    messageForkActivities.set(thread.id, activity);
  }
  return activity;
}

function convertActivity(
  item: OrchestrationV2TurnItem,
  requestPending: boolean,
): OrchestrationThreadActivity | null {
  if (item.type === "system_notice" && item.viewcodeActivity !== undefined)
    return item.viewcodeActivity;
  if (
    ["user_message", "assistant_message", "reasoning", "proposed_plan", "checkpoint"].includes(
      item.type,
    )
  )
    return null;
  const base = {
    id: EventId.make(`viewcode:item:${item.id}`),
    turnId: turnId(item.runId),
    createdAt: iso(item.startedAt ?? item.updatedAt),
  };
  const status = item.status;
  const pending = status === "pending" || status === "running" || status === "waiting";
  // Mobile draws these two kinds as a divider and a model-to-model row; as plain tool rows they
  // read "compaction" and "handoff". Anything unfinished or unnamed stays a tool row.
  if (item.type === "compaction" && status === "completed") {
    const tokens = (count: number) =>
      count >= 1000 ? `${Math.round(count / 1000)}K` : String(count);
    return {
      ...base,
      tone: "info",
      kind: "context-compaction",
      summary:
        item.beforeTokenCount !== undefined && item.afterTokenCount !== undefined
          ? `Compacted context ${tokens(item.beforeTokenCount)} → ${tokens(item.afterTokenCount)} tokens`
          : "Context compacted",
      payload: item,
    };
  }
  if (item.type === "handoff" && status !== "failed") {
    const fromModel = item.fromModelSelections?.at(-1)?.model;
    if (fromModel && item.toModel) {
      return {
        ...base,
        tone: "info",
        kind: "viewcode.handoff",
        summary: "Context handoff",
        payload: {
          ...item,
          from: { model: fromModel, instanceId: item.fromProviderInstanceIds.at(-1) },
          to: { model: item.toModel, instanceId: item.toProviderInstanceId },
        },
      };
    }
  }
  // As a plain tool row this led nowhere. Web's fork row opens the same chat.
  if (item.type === "fork") {
    return forkActivity(
      base.id,
      item.source.type === "run"
        ? { threadId: item.source.threadId, direction: "from" }
        : { threadId: item.targetThreadId, direction: "to" },
      base.createdAt,
    );
  }
  switch (item.type) {
    case "approval_request":
      return {
        ...base,
        tone: "approval",
        kind: requestPending ? "approval.requested" : "approval.resolved",
        summary: item.prompt || "Approval requested",
        payload: {
          ...item,
          requestId: item.requestId,
          status,
          ...(item.prompt ? { detail: item.prompt } : {}),
        },
      };
    case "user_input_request":
      return {
        ...base,
        tone: "approval",
        kind: requestPending ? "user-input.requested" : "user-input.resolved",
        summary: item.title || "Input requested",
        // The work log folds a question with its answer and reads the answer beside the request.
        payload: { ...item, ...item.questionAnswer, requestId: item.requestId, status },
      };
    case "error":
      return {
        ...base,
        tone: "error",
        kind: "provider.error",
        summary: item.failure.message,
        payload: item.failure,
      };
    case "system_notice":
      return {
        ...base,
        tone: "info",
        kind: "runtime.notice",
        summary: item.message || "Notice",
        payload: item,
      };
    case "notification":
      return {
        ...base,
        tone: "info",
        kind: "runtime.notice",
        summary: item.summary,
        payload: item,
      };
    default:
      return {
        ...base,
        tone: "tool",
        // A call in flight is an update of a running call, not a start notice: mobile's work log
        // drops start notices (v1 sent one before every call's updates), which hid every running
        // call, and every working agent, until it finished.
        kind: pending ? "tool.updated" : "tool.completed",
        summary: item.title || item.type.replaceAll("_", " "),
        payload: {
          ...item,
          toolCallId: item.id,
          toolName: item.type === "dynamic_tool" ? item.toolName : item.type,
          itemType: item.type === "dynamic_tool" ? "mcp_tool_call" : item.type,
          title: item.title ?? item.type.replaceAll("_", " "),
          ...(item.type === "command_execution" && item.output ? { detail: item.output } : {}),
          data: {
            ...item,
            ...(item.type === "command_execution" ? { command: item.input } : {}),
            ...(item.type === "file_change"
              ? {
                  files: [
                    { path: item.fileName, additions: item.additions, deletions: item.deletions },
                  ],
                }
              : {}),
          },
          status,
          ...(item.type === "command_execution"
            ? { command: item.input, output: item.output }
            : {}),
          ...(item.type === "file_change"
            ? {
                files: [
                  { path: item.fileName, additions: item.additions, deletions: item.deletions },
                ],
              }
            : {}),
        },
      };
  }
}

function latestTurnFor(
  run: OrchestrationV2Run | undefined,
  projection: OrchestrationV2ThreadProjection,
): OrchestrationLatestTurn | null {
  if (run === undefined) return null;
  return {
    turnId: TurnId.make(run.id),
    state: turnState(run.status),
    requestedAt: iso(run.requestedAt),
    startedAt: nullableIso(run.startedAt),
    completedAt: nullableIso(run.completedAt),
    assistantMessageId:
      projection.messages.findLast(
        (message) => message.runId === run.id && message.role === "assistant",
      )?.id ?? null,
  };
}

export function viewCodeThread(projection: OrchestrationV2ThreadProjection): ViewCodeThread {
  const thread = projection.thread;
  const items = projection.visibleTurnItems.map(({ item }) => item);
  const latestRun = [...projection.runs].sort((left, right) => left.ordinal - right.ordinal).at(-1);
  const pendingRequests = projection.runtimeRequests.filter(
    (request) => request.status === "pending",
  );
  const latestTurn = latestTurnFor(latestRun, projection);
  const pendingRequestIds = new Set(pendingRequests.map((request) => request.id));
  const nativeMessageIds = new Set(projection.messages.map((message) => message.id));
  const inheritedMessages = projection.visibleTurnItems.flatMap((row): OrchestrationMessage[] => {
    const { item } = row;
    if (
      (item.type !== "user_message" && item.type !== "assistant_message") ||
      nativeMessageIds.has(item.messageId)
    )
      return [];
    const message = itemMessageFor(row);
    return message === null ? [] : [message];
  });
  const visibleMessagePositions = new Map(
    items.flatMap((item, position): [string, number][] =>
      item.type === "user_message" || item.type === "assistant_message"
        ? [[item.messageId, position]]
        : item.type === "reasoning"
          ? [[`viewcode:reasoning:${item.id}`, position]]
          : [],
    ),
  );
  // A message the server wrote to wake the agent is not something the user said. Web draws only
  // its notification turn item; here a delegated agent's report keeps its body as a report row,
  // which replaces that notice, and every other wake is left to its notice.
  const reportNotices = items.filter(
    (item): item is NotificationTurnItem =>
      item.type === "notification" &&
      item.source.kind === "delegated_task" &&
      item.outcome !== "updated",
  );
  const reportedNotices = new Set<OrchestrationV2TurnItem>();
  const conversation = projection.messages.flatMap((message): OrchestrationMessage[] => {
    const taskIds = reportedTaskIds(message);
    if (taskIds === null) return message.notification === undefined ? [messageFor(message)] : [];
    // A wake that only points at task_status has nothing to read: its notice says it all.
    if (reportOf(message).body === "") return [];
    const key = taskIds.join("\n");
    const candidates = reportNotices.filter(
      (item) =>
        item.source.kind === "delegated_task" &&
        item.source.taskIds.join("\n") === key &&
        !reportedNotices.has(item),
    );
    const notice = candidates.find((item) => item.runId === message.runId) ?? candidates[0];
    if (notice !== undefined) reportedNotices.add(notice);
    return [reportMessageFor(message, notice)];
  });
  const messages = stableList(
    messageLists,
    [
      ...conversation,
      ...inheritedMessages,
      ...projection.visibleTurnItems.flatMap((row): OrchestrationMessage[] => {
        const message = row.item.type === "reasoning" ? itemMessageFor(row) : null;
        return message === null ? [] : [message];
      }),
    ].sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) ||
        (visibleMessagePositions.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
          (visibleMessagePositions.get(right.id) ?? Number.MAX_SAFE_INTEGER),
    ),
  );
  return {
    id: thread.id,
    projectId: thread.projectId,
    title: thread.title,
    modelSelection: thread.modelSelection,
    runtimeMode: thread.runtimeMode,
    interactionMode: thread.interactionMode,
    branch: thread.branch,
    worktreePath: thread.worktreePath,
    linkedPullRequest: thread.linkedPullRequest,
    pullRequests: thread.pullRequests ?? [],
    branchPullRequest: thread.branchPullRequest,
    latestTurn,
    session:
      latestRun === undefined && projection.providerSessions.length === 0
        ? null
        : {
            threadId: thread.id,
            status: sessionStatus(latestRun?.status ?? "idle"),
            providerName: projection.providerSessions.at(-1)?.driver ?? null,
            providerInstanceId: thread.providerInstanceId,
            runtimeMode: thread.runtimeMode,
            activeTurnId: latestTurn?.state === "running" ? latestTurn.turnId : null,
            lastError: projection.providerSessions.at(-1)?.lastError ?? null,
            updatedAt: iso(thread.updatedAt),
          },
    latestUserMessageAt: messages.findLast((message) => message.role === "user")?.createdAt ?? null,
    hasPendingApprovals: pendingRequests.some(
      (request) => runtimeRequestNeed(request.kind) === "approval",
    ),
    hasPendingUserInput: pendingRequests.some(
      (request) => runtimeRequestNeed(request.kind) === "question",
    ),
    hasActionableProposedPlan: projection.plans.some(
      (plan) =>
        plan.kind === "proposed_plan" && (plan.status === "active" || plan.status === "draft"),
    ),
    parentThreadId: childParentThreadId(thread),
    kind: thread.kind ?? null,
    goal: thread.viewcodeGoal ?? null,
    debugMode: thread.debugMode ?? false,
    createdAt: iso(thread.createdAt),
    updatedAt: iso(thread.updatedAt),
    archivedAt: nullableIso(thread.archivedAt),
    settledOverride: thread.settledOverride,
    settledAt: nullableIso(thread.settledAt),
    unsettledAt: nullableIso(thread.unsettledAt),
    snoozedUntil: nullableIso(thread.snoozedUntil),
    snoozedAt: nullableIso(thread.snoozedAt),
    pinnedAt: nullableIso(thread.pinnedAt),
    pinOrderKey: thread.pinOrderKey ?? null,
    activeOrderKey: thread.activeOrderKey ?? null,
    autoSettleDisabledAt: nullableIso(thread.autoSettleDisabledAt),
    deletedAt: nullableIso(thread.deletedAt),
    titleRegeneration:
      thread.titleRegeneration == null
        ? null
        : {
            requestId: thread.titleRegeneration.requestId,
            startedAt: iso(thread.titleRegeneration.startedAt),
          },
    messages,
    activities: stableList(
      activityLists,
      [
        messageForkActivity(thread),
        ...projection.visibleTurnItems
          .filter((row) => !reportedNotices.has(row.item))
          .map((row) =>
            isTurnItemCard(row)
              ? turnItemCardActivity(row)
              : activityFor(row.item, pendingRequestIds),
          ),
      ].filter((activity): activity is OrchestrationThreadActivity => activity !== null),
    ),
    proposedPlans: items.flatMap((item) =>
      item.type !== "proposed_plan"
        ? []
        : [
            {
              id: item.planId,
              turnId: turnId(item.runId),
              planMarkdown: item.markdown,
              implementedAt: null,
              implementationThreadId: null,
              createdAt: iso(item.startedAt ?? item.updatedAt),
              updatedAt: iso(item.updatedAt),
            },
          ],
    ),
    checkpoints: projection.checkpoints.flatMap((checkpoint) =>
      checkpoint.runId === null || checkpoint.appRunOrdinal === null
        ? []
        : [
            {
              turnId: TurnId.make(checkpoint.runId),
              checkpointTurnCount: checkpoint.appRunOrdinal,
              checkpointRef: checkpoint.ref,
              status: checkpoint.status === "stale" ? "missing" : checkpoint.status,
              files: checkpoint.files,
              assistantMessageId:
                projection.messages.findLast(
                  (message) => message.role === "assistant" && message.runId === checkpoint.runId,
                )?.id ?? null,
              completedAt: iso(checkpoint.capturedAt),
            },
          ],
    ),
  };
}

export function scopeThread(
  environmentId: EnvironmentId,
  projection: OrchestrationV2ThreadProjection,
): EnvironmentThread {
  return { ...viewCodeThread(projection), environmentId, projection };
}

export function formatSubagentModelLabel(
  model: string | null,
  effort: string | null,
): string | null {
  if (!model) return null;
  const compact = model
    .replace(/^claude-/, "")
    .replace(/-\d{8}$/, "")
    .replace(/-latest$/, "");
  return effort ? `${compact} · ${effort}` : compact;
}
