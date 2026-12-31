import { PositiveInt, TrimmedNonEmptyString, ThreadId } from "@t3tools/contracts/baseSchemas";
import { GitCommandFailureReason, GitManagerFailureReason } from "@t3tools/contracts/git";
import {
  OrchestratorMcpEnvironmentTarget,
  OrchestratorMcpFailure,
} from "@t3tools/contracts/orchestratorMcp";
import {
  AgentReviewMode,
  LocalReviewScope,
  ReviewFindingKey,
  ReviewFindingSeverity,
  ReviewFindingsMode,
  ReviewFindingsReport,
  ReviewPostFindingsError,
  ReviewPreviousSummary,
  REVIEW_POST_MAX_OVERALL_COMMENT_CHARS,
} from "@t3tools/contracts/reviewFindings";
import {
  PullRequestOperationError,
  PullRequestCheck,
  PullRequestCommentKind,
  PullRequestChecksState,
  PullRequestFilePath,
  PullRequestInvolvement,
  PullRequestListState,
  PullRequestMergeability,
  PullRequestMergeMethod,
  PullRequestReviewDecision,
  PullRequestState,
  PullRequestVisibility,
  PullRequestReviewVerdict,
  PullRequestUnavailableError,
} from "@t3tools/contracts/pullRequest";
import { ReviewSkillError, SubmitReviewSkillInput } from "@t3tools/contracts/reviewSkill";
import { McpCapabilityUnavailableError } from "@t3tools/contracts/previewAutomation";
import {
  PullRequestReviewGuide,
  PullRequestReviewGuideRun,
} from "@t3tools/contracts/pullRequestReviewGuide";
import { SourceControlFailureReason } from "@t3tools/contracts/sourceControl";
import {
  PullRequestWatchUntil,
  ThreadPullRequestLinkSource,
} from "@t3tools/contracts/threadPullRequest";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as ToolFailures from "../../ToolFailures.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as GitManager from "../../../git/GitManager.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as PullRequestWatchService from "../../../pullRequest/PullRequestWatchService.ts";
import {
  PullRequestBranchHasNoneError,
  PullRequestUrlInvalidError,
  PullRequestTargetIncompleteError,
  PullRequestHostRequiredError,
  PullRequestUrlUnavailableError,
  PullRequestRepositoryInvalidError,
} from "../../../pullRequest/pullRequestTarget.ts";
import * as PullRequestService from "../../../pullRequest/PullRequestService.ts";
import * as PullRequestReviewGuideService from "../../../pullRequest/PullRequestReviewGuideService.ts";
import * as PullRequestAgentReview from "../../../pullRequest/PullRequestAgentReview.ts";
import * as ReviewFindingsPoster from "../../../review/ReviewFindingsPoster.ts";
import * as ReviewActivityStore from "../../../review/ReviewActivityStoreV2.ts";
import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import * as ProjectReviewSkill from "../../../review/ProjectReviewSkill.ts";
import {
  SUBMIT_REVIEW_FINDINGS_TOOL,
  SUBMIT_REVIEW_SKILL_TOOL,
} from "../../../review/ReviewPlaybook.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  Orchestrator.OrchestratorV2,
  ProjectService.ProjectService,
];

const forgeDependencies = [...dependencies, PullRequestService.PullRequestService];

const guideDependencies = [
  ...dependencies,
  PullRequestReviewGuideService.PullRequestReviewGuideService,
];

const watchDependencies = [...dependencies, PullRequestWatchService.PullRequestWatchService];

export const PullRequestTargetInput = Schema.Struct({
  environmentId: OrchestratorMcpEnvironmentTarget,
  threadId: Schema.optional(
    ThreadId.annotate({
      description: "Thread. Default: this thread.",
    }),
  ),
  url: Schema.optional(
    TrimmedNonEmptyString.annotate({
      description: "Custom HTTP(S) URLs also need repository and number.",
    }),
  ),
  repository: Schema.optional(TrimmedNonEmptyString),
  number: Schema.optional(PositiveInt),
  host: Schema.optional(
    TrimmedNonEmptyString.annotate({
      description: "Default: this project's host.",
    }),
  ),
});
export type PullRequestTargetInput = typeof PullRequestTargetInput.Type;

const BranchDefaultNumber = Schema.optional(
  PositiveInt.annotate({ description: "Default: branch PR." }),
);

export class PullRequestThreadRequiredError extends Schema.TaggedError<PullRequestThreadRequiredError>()(
  "PullRequestThreadRequiredError",
  {
    acceptsThreadId: Schema.optional(Schema.Boolean),
    linked: Schema.optional(Schema.Boolean),
  },
) {
  override get message(): string {
    if (this.linked === true) {
      return this.acceptsThreadId === false
        ? "This tool acts on the calling thread, so it cannot run in a linked environment."
        : "Pass threadId explicitly for calls to a linked environment.";
    }
    return this.acceptsThreadId === false
      ? "This tool requires a T3 thread: this MCP client is not running inside one."
      : "Pass threadId: this MCP client is not running inside a T3 thread.";
  }
}

export class PullRequestThreadNotFoundError extends Schema.TaggedError<PullRequestThreadNotFoundError>()(
  "PullRequestThreadNotFoundError",
  { threadId: Schema.String },
) {
  override get message(): string {
    return `Thread ${this.threadId} was not found.`;
  }
}

export class PullRequestLinkFailedError extends Schema.TaggedError<PullRequestLinkFailedError>()(
  "PullRequestLinkFailedError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not link the pull request.";
  }
}

export class PullRequestUnlinkFailedError extends Schema.TaggedError<PullRequestUnlinkFailedError>()(
  "PullRequestUnlinkFailedError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not unlink the pull request.";
  }
}

export class PullRequestListFailedError extends Schema.TaggedError<PullRequestListFailedError>()(
  "PullRequestListFailedError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not list the pull request.";
  }
}

export class PullRequestProjectNotFoundError extends Schema.TaggedError<PullRequestProjectNotFoundError>()(
  "PullRequestProjectNotFoundError",
  { repository: Schema.String },
) {
  override get message(): string {
    return `No project in this environment is a checkout of ${this.repository}, so its pull requests cannot be read here. Add one with t3_project_create.`;
  }
}

export class PullRequestGuideFailedError extends Schema.TaggedError<PullRequestGuideFailedError>()(
  "PullRequestGuideFailedError",
  { detail: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {
  override get message(): string {
    return this.detail;
  }
}

export class PullRequestReviewFailedError extends Schema.TaggedError<PullRequestReviewFailedError>()(
  "PullRequestReviewFailedError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not start the review.";
  }
}

export class ReviewFindingsFailedError extends Schema.TaggedError<ReviewFindingsFailedError>()(
  "ReviewFindingsFailedError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not record the review findings.";
  }
}

export class ReviewFindingsTargetMissingError extends Schema.TaggedError<ReviewFindingsTargetMissingError>()(
  "ReviewFindingsTargetMissingError",
  {},
) {
  override get message(): string {
    return "This thread has no linked pull request. Pass target local for a review of local changes.";
  }
}

export class ReviewPostFailedError extends Schema.TaggedError<ReviewPostFailedError>()(
  "ReviewPostFailedError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not read the review findings to post.";
  }
}

/** Posting is something the user asks for, never something an agent decides. */
export class ReviewPostNotRequestedError extends Schema.TaggedError<ReviewPostNotRequestedError>()(
  "ReviewPostNotRequestedError",
  {},
) {
  override get message(): string {
    return "Posting needs the user's explicit request in this chat or a click in the Review panel. This turn was not started by the user's own message, so nothing was posted.";
  }
}

export class ReviewPostNothingError extends Schema.TaggedError<ReviewPostNothingError>()(
  "ReviewPostNothingError",
  {
    reason: Schema.Literals([
      "no-findings",
      "local",
      "unknown-key",
      "none-selected",
      "already-posted",
    ]),
  },
) {
  override get message(): string {
    switch (this.reason) {
      case "no-findings":
        return "No review findings were found on this thread or on a thread linked to its pull request.";
      case "local":
        return "These findings are about local changes, so there is no pull request to post them to.";
      case "unknown-key":
        return "Some keys do not name a finding of this review. Keys are finding:<index> and check:<index>, counted from 0.";
      case "none-selected":
        return "No finding matches what was asked for.";
      case "already-posted":
        return "Every finding asked for was already posted.";
    }
  }
}

/** The codes analytics reports for a host's refusal, by the reason the forge layer gave. */
const FORGE_FAILURE_CODES = {
  "missing-tool": "PullRequestForgeToolMissing",
  unauthenticated: "PullRequestForgeUnauthenticated",
  forbidden: "PullRequestForgeForbidden",
  "rate-limited": "PullRequestForgeRateLimited",
  "not-found": "PullRequestForgeNotFound",
  unreachable: "PullRequestForgeUnreachable",
  invalid: "PullRequestForgeInvalid",
} as const satisfies Record<SourceControlFailureReason, string>;

/** Why a call failed on this machine, not at the host: from this toolkit, GitManager, or Git. */
export const PullRequestLocalFailure = Schema.Union([
  Schema.Literals([
    "project-unreadable",
    "several-repositories",
    "unknown-host",
    "push-hooks-declined",
    "push-hooks-unconfirmed",
    "push-hooks-changing",
    "push-hooks-unapproved",
    "git-failed",
  ]),
  GitManagerFailureReason,
  GitCommandFailureReason,
]);
export type PullRequestLocalFailure = typeof PullRequestLocalFailure.Type;

/** The codes analytics reports for a call that failed on this machine rather than at the host. */
const LOCAL_FAILURE_CODES = {
  "project-unreadable": "PullRequestProjectUnreadable",
  "several-repositories": "PullRequestSeveralRepositories",
  "unknown-host": "PullRequestUnknownHost",
  "push-hooks-declined": "PullRequestPushHooksDeclined",
  "push-hooks-unconfirmed": "PullRequestPushHooksUnconfirmed",
  "push-hooks-changing": "PullRequestPushHooksChanging",
  "push-hooks-unapproved": "PullRequestPushHooksUnapproved",
  "git-failed": "PullRequestGitFailed",
  "branch-missing": "PullRequestBranchMissing",
  "branch-not-checked-out": "PullRequestBranchNotCheckedOut",
  "worktree-stale": "PullRequestWorktreeStale",
  "head-moved": "PullRequestHeadMoved",
  "detached-head": "PullRequestDetachedHead",
  "head-is-base": "PullRequestHeadIsBase",
  "not-pushed": "PullRequestNotPushed",
  "unpushed-commits": "PullRequestUnpushedCommits",
  "push-failed": "PullRequestPushFailed",
  "upstream-not-recorded": "PullRequestUpstreamNotRecorded",
  "push-hooks-unreadable": "PullRequestPushHooksUnreadable",
  "private-unsupported": "PullRequestPrivateUnsupported",
  "body-not-written": "PullRequestBodyNotWritten",
  authentication_failed: "PullRequestGitAuthenticationFailed",
  branch_already_exists: "PullRequestGitBranchAlreadyExists",
  branch_checked_out_in_worktree: "PullRequestGitBranchCheckedOutInWorktree",
  config_locked: "PullRequestGitConfigLocked",
  host_key_unverified: "PullRequestGitHostKeyUnverified",
  not_a_repository: "PullRequestGitNotARepository",
  path_already_exists: "PullRequestGitPathAlreadyExists",
  push_hook_failed: "PullRequestGitPushHookFailed",
  push_rejected_by_remote: "PullRequestGitPushRejectedByRemote",
  push_rejected_non_fast_forward: "PullRequestGitPushRejectedNonFastForward",
  ref_name_conflict: "PullRequestGitRefNameConflict",
  ref_not_found: "PullRequestGitRefNotFound",
  remote_unreachable: "PullRequestGitRemoteUnreachable",
  tag_would_be_clobbered: "PullRequestGitTagWouldBeClobbered",
} as const satisfies Record<PullRequestLocalFailure, string>;

export class PullRequestForgeError extends Schema.TaggedError<PullRequestForgeError>()(
  "PullRequestForgeError",
  {
    detail: Schema.optional(Schema.String),
    reason: Schema.optional(SourceControlFailureReason),
    local: Schema.optional(PullRequestLocalFailure),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return this.detail ?? "Could not read this thread's project.";
  }

  get [ToolFailures.FailureCode](): string {
    if (this.reason !== undefined) return FORGE_FAILURE_CODES[this.reason];
    return this.local === undefined ? this._tag : LOCAL_FAILURE_CODES[this.local];
  }
}

export class PullRequestCursorInvalidError extends Schema.TaggedError<PullRequestCursorInvalidError>()(
  "PullRequestCursorInvalidError",
  {},
) {
  override get message(): string {
    return "This cursor is not from this tool. Pass a nextCursor from its last result.";
  }
}

export class PullRequestNothingToDoError extends Schema.TaggedError<PullRequestNothingToDoError>()(
  "PullRequestNothingToDoError",
  { detail: Schema.String },
) {
  override get message(): string {
    return this.detail;
  }
}

export const PullRequestToolError = Schema.Union([
  PullRequestReviewFailedError,
  ReviewFindingsFailedError,
  ReviewFindingsTargetMissingError,
  ReviewPostFailedError,
  ReviewPostNotRequestedError,
  ReviewPostNothingError,
  PullRequestAgentReview.PullRequestAgentReviewError,
  ReviewSkillError,
  ReviewPostFindingsError,
  PullRequestUnavailableError,
  PullRequestOperationError,
  OrchestratorMcpFailure,
  McpCapabilityUnavailableError,
  PullRequestUrlInvalidError,
  PullRequestTargetIncompleteError,
  PullRequestHostRequiredError,
  PullRequestUrlUnavailableError,
  PullRequestRepositoryInvalidError,
  PullRequestThreadRequiredError,
  PullRequestThreadNotFoundError,
  PullRequestLinkFailedError,
  PullRequestUnlinkFailedError,
  PullRequestListFailedError,
  PullRequestWatchService.PullRequestWatchFailedError,
  PullRequestUnavailableError,
  PullRequestWatchService.PullRequestWatchFromSubagentError,
  PullRequestProjectNotFoundError,
  PullRequestGuideFailedError,
  PullRequestForgeError,
  PullRequestBranchHasNoneError,
  PullRequestNothingToDoError,
  PullRequestCursorInvalidError,
]);
export type PullRequestToolError = typeof PullRequestToolError.Type;

const PullRequestIdentity = {
  host: Schema.String,
  repository: Schema.String,
  number: Schema.Int,
  url: Schema.String,
};

/** A delegated child's report is how its parent learns the PR, so the link result asks for it. */
export const CHILD_PULL_REQUEST_REPORT_NEXT =
  "End your reply with: PR <full URL>, head <SHA>, checks and reviews <state>.";

/** Small models link despite the standing instructions, but act on what a call just returned. */
export const OPENED_PULL_REQUEST_NEXT =
  "Already linked. Use unlink_pull_request only if the user wants no links. To keep the thread open, pass settleThread:false on pull_request_merge.";

export const LinkPullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  alreadyLinked: Schema.Boolean,
  next: Schema.optional(Schema.String),
});
export type LinkPullRequestResult = typeof LinkPullRequestResult.Type;

const PullRequestNumbersByRepository = Schema.Array(
  Schema.Struct({
    host: Schema.String,
    repository: Schema.String,
    numbers: Schema.Array(Schema.Int),
  }),
);

export const LinkPullRequestsResult = Schema.Struct({
  linked: PullRequestNumbersByRepository,
  alreadyLinked: PullRequestNumbersByRepository,
  linkedCount: Schema.Int,
  invalidUrls: Schema.optional(Schema.Array(Schema.String)),
  next: Schema.optional(Schema.String),
});
export type LinkPullRequestsResult = typeof LinkPullRequestsResult.Type;

/** A PR opened from a CLI never shows OPENED_PULL_REQUEST_NEXT. */
export const UNLINKED_PULL_REQUEST_NEXT =
  "Do not relink. A branch merge can still settle this thread. To keep it open, pass settleThread:false on pull_request_merge.";

export const UnlinkPullRequestResult = Schema.Struct({
  host: Schema.String,
  repository: Schema.String,
  number: Schema.Int,
  wasLinked: Schema.Boolean,
  next: Schema.optional(Schema.String),
});
export type UnlinkPullRequestResult = typeof UnlinkPullRequestResult.Type;

export const UnlinkPullRequestsResult = Schema.Struct({
  unlinked: Schema.Array(
    Schema.Struct({
      host: Schema.String,
      repository: Schema.String,
      state: PullRequestState,
      numbers: Schema.Array(Schema.Int),
    }),
  ),
  unlinkedCount: Schema.Int,
  remaining: Schema.Int,
});
export type UnlinkPullRequestsResult = typeof UnlinkPullRequestsResult.Type;

export const WatchPullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  watching: Schema.Boolean,
  wasWatching: Schema.Boolean,
  state: Schema.optional(
    Schema.Literals(["merged", "closed"]).annotate({
      description: "The PR already ended, so nothing was watched.",
    }),
  ),
  checksState: Schema.optional(PullRequestChecksState),
  snoozedUntil: Schema.optional(
    Schema.String.annotate({
      description: "The thread stays snoozed until this time, so it is not back in the inbox yet.",
    }),
  ),
  next: Schema.optional(Schema.String),
});
export type WatchPullRequestResult = typeof WatchPullRequestResult.Type;

export const alreadyEndedWatchNext = (state: "merged" | "closed") =>
  `This PR is already ${state}, so there is nothing to watch. Report that and end your turn.`;

export const snoozedUnwatchNext = (snoozedUntil: string) =>
  `This thread stays snoozed until ${snoozedUntil}, so it is not back in the user's inbox. If you hand the work back, say the thread is snoozed rather than in their inbox.`;

export const CHECKS_ALREADY_PASSED_WATCH_NEXT =
  "Checks already pass on this head, so no wake will come for them. Act on that now; the watch still wakes you on later changes.";

export const ThreadPullRequestEntry = Schema.Struct({
  ...PullRequestIdentity,
  source: ThreadPullRequestLinkSource,
  watching: Schema.Boolean,
  state: Schema.NullOr(PullRequestState),
  title: Schema.NullOr(Schema.String),
  headBranch: Schema.NullOr(Schema.String),
  baseBranch: Schema.NullOr(Schema.String),
  isDraft: Schema.NullOr(Schema.Boolean),
  stack: Schema.NullOr(
    Schema.Struct({
      kind: Schema.Literals(["native", "derived"]),
      /** 1-based layer from the bottom; siblings share a layer. */
      position: Schema.Int,
      size: Schema.Int,
    }),
  ),
});
export type ThreadPullRequestEntry = typeof ThreadPullRequestEntry.Type;

export const ListThreadPullRequestsResult = Schema.Struct({
  pullRequests: Schema.Array(ThreadPullRequestEntry),
  chains: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["native", "derived"]),
      /** Bottom to top; each pull request comes before the ones built on it. */
      numbers: Schema.Array(Schema.Int),
    }),
  ),
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: Schema.NullOr(Schema.String),
});
export type ListThreadPullRequestsResult = typeof ListThreadPullRequestsResult.Type;

export const ReviewPullRequestInput = Schema.Struct({
  ...PullRequestTargetInput.fields,
  mode: Schema.optional(
    AgentReviewMode.annotate({
      description:
        "quick (default): one agent, one pass. deep: several agents review through different lenses and try to disprove each other's findings. security: a security audit of the change and the code it reaches. deep and security use more of the user's plan.",
    }),
  ),
  focus: Schema.optional(
    TrimmedNonEmptyString.check(Schema.isMaxLength(500)).annotate({
      description: 'What the reviewer should look at most closely, for example "error handling".',
    }),
  ),
  findingsMode: Schema.optional(
    ReviewFindingsMode.annotate({
      description:
        "What the user does with the findings: fix them, or post them to the pull request as review comments. Defaults to comment when the pull request is somebody else's and fix when it is the user's own; pass it only when the user asked for the other.",
    }),
  ),
});
export type ReviewPullRequestInput = typeof ReviewPullRequestInput.Type;

export const ReviewLocalChangesInput = Schema.Struct({
  mode: ReviewPullRequestInput.fields.mode,
  focus: ReviewPullRequestInput.fields.focus,
  scope: Schema.optional(
    LocalReviewScope.annotate({
      description:
        'What to review: {"kind":"uncommitted"}, {"kind":"branch","base":"main"} (base defaults to the remote\'s default branch) or {"kind":"commit","sha":"..."}. Default: the uncommitted changes, or the branch when there are none.',
    }),
  ),
});
export type ReviewLocalChangesInput = typeof ReviewLocalChangesInput.Type;

export const ReviewLocalChangesResult = Schema.Struct({
  threadId: Schema.String.annotate({ description: "The new review thread." }),
  title: Schema.String,
});
export type ReviewLocalChangesResult = typeof ReviewLocalChangesResult.Type;

export const ReviewPullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  threadId: Schema.String.annotate({ description: "The new review thread." }),
  title: Schema.String,
});
export type ReviewPullRequestResult = typeof ReviewPullRequestResult.Type;

export const SubmitReviewFindingsInput = Schema.Struct({
  ...ReviewFindingsReport.fields,
  target: Schema.optional(
    Schema.Literals(["pull-request", "local"]).annotate({
      description:
        "What you reviewed. Defaults to the pull request linked to this thread, or local when none is linked.",
    }),
  ),
  mode: Schema.optional(
    ReviewFindingsMode.annotate({
      description:
        "Pass only when the review request names one. Otherwise ViewCode decides: review comments for somebody else's pull request, fixes for the user's own or for local changes.",
    }),
  ),
  previous: Schema.optional(
    ReviewPreviousSummary.annotate({
      description:
        "Only for a re-review: how many of the previous review's findings are fixed and how many are still open. Still-open ones are also passed again in findings or needsChecking.",
    }),
  ),
  complete: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "false while you are still reviewing: the findings verified so far, shown to the user at once. Default true: the review is done and this is its final set.",
    }),
  ),
});
export type SubmitReviewFindingsInput = typeof SubmitReviewFindingsInput.Type;

export const SubmitReviewFindingsResult = Schema.Struct({
  target: Schema.Literals(["pull-request", "local"]),
  findings: Schema.Int,
  needsChecking: Schema.Int,
  message: Schema.String,
});
export type SubmitReviewFindingsResult = typeof SubmitReviewFindingsResult.Type;

export const SubmitReviewSkillResult = Schema.Struct({
  lessons: Schema.Int,
  message: Schema.String,
});
export type SubmitReviewSkillResult = typeof SubmitReviewSkillResult.Type;

export const PostReviewFindingsInput = Schema.Struct({
  findingsActivityId: Schema.optional(
    TrimmedNonEmptyString.annotate({
      description:
        "The findings to post from. Defaults to the latest review findings on this thread, or on a thread linked to the same pull request.",
    }),
  ),
  keys: Schema.optional(
    Schema.Array(ReviewFindingKey).check(Schema.isMinLength(1)).annotate({
      description:
        'Exactly which findings to post: "finding:<index>" in findings, "check:<index>" in needsChecking, counted from 0. Omit to post the reported findings, all of them or those of the severities given.',
    }),
  ),
  severities: Schema.optional(
    Schema.Array(ReviewFindingSeverity).check(Schema.isMinLength(1)).annotate({
      description:
        'Post only the reported findings of these severities, for example ["blocker"] for "post the blockers". Ignored with keys.',
    }),
  ),
  verdict: Schema.optional(
    PullRequestReviewVerdict.annotate({
      description:
        "comment (default). approve or request-changes only when the user said so in their latest message.",
    }),
  ),
  overallComment: Schema.optional(
    Schema.String.check(Schema.isMaxLength(REVIEW_POST_MAX_OVERALL_COMMENT_CHARS)).annotate({
      description: "The review's own text above the findings. Only words the user asked for.",
    }),
  ),
});
export type PostReviewFindingsInput = typeof PostReviewFindingsInput.Type;

export const PostReviewFindingsResult = Schema.Struct({
  url: Schema.String.annotate({ description: "The pull request the review was posted on." }),
  posted: Schema.Int,
  inline: Schema.Int.annotate({ description: "Posted on their line of the diff." }),
  inText: Schema.Int.annotate({
    description: "Posted in the review's text because the diff does not show their line.",
  }),
  alreadyPosted: Schema.Int.annotate({
    description: "Asked for but posted before, so left out.",
  }),
  headMoved: Schema.Boolean.annotate({
    description:
      "The pull request has commits the review did not read; the comments sit on the reviewed commit.",
  }),
});
export type PostReviewFindingsResult = typeof PostReviewFindingsResult.Type;

const LinkPullRequestTool = Tool.make("link_pull_request", {
  description:
    "Link a PR to this thread. Needs url or number. For several, use `link_pull_requests`.",
  parameters: PullRequestTargetInput,
  success: LinkPullRequestResult,
  failure: PullRequestToolError,
  dependencies,
})
  .annotate(Tool.Title, "Link pull request to thread")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const LinkPullRequestsTool = Tool.make("link_pull_requests", {
  description:
    "Link several PRs to a thread. Use it instead of one `link_pull_request` per PR. URLs that are not PRs come back in `invalidUrls`.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    threadId: Schema.optional(ThreadId.annotate({ description: "Thread. Default: this thread." })),
    urls: Schema.Array(TrimmedNonEmptyString).check(Schema.isMinLength(1)),
  }),
  success: LinkPullRequestsResult,
  failure: PullRequestToolError,
  dependencies,
})
  .annotate(Tool.Title, "Link pull requests to thread")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const UnlinkPullRequestTool = Tool.make("unlink_pull_request", {
  description: "Remove a PR link from this thread. Needs url or number.",
  parameters: PullRequestTargetInput,
  success: UnlinkPullRequestResult,
  failure: PullRequestToolError,
  dependencies,
})
  .annotate(Tool.Title, "Unlink pull request from thread")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const UnlinkPullRequestsTool = Tool.make("unlink_pull_requests", {
  description: "Bulk unlink PRs by last known state. Unknown states stay linked.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    threadId: Schema.optional(ThreadId.annotate({ description: "Thread. Default: this thread." })),
    states: Schema.Array(PullRequestState).check(Schema.isMinLength(1)),
  }),
  success: UnlinkPullRequestsResult,
  failure: PullRequestToolError,
  dependencies,
})
  .annotate(Tool.Title, "Unlink pull requests by state")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const ListThreadPullRequestsTool = Tool.make("list_thread_pull_requests", {
  description:
    "List a thread's PRs, with last known state and stack order (bottom to top). Not an end-of-work check.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    threadId: Schema.optional(ThreadId.annotate({ description: "Thread. Default: this thread." })),
    states: Schema.optional(Schema.Array(PullRequestState)),
    cursor: Schema.optional(Schema.String),
  }),
  success: ListThreadPullRequestsResult,
  failure: PullRequestToolError,
  dependencies,
})
  .annotate(Tool.Title, "List thread pull requests")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const UnwatchPullRequestInput = Schema.Struct({
  ...PullRequestTargetInput.fields,
  number: BranchDefaultNumber,
});

const WatchPullRequestInput = Schema.Struct({
  ...UnwatchPullRequestInput.fields,
  until: Schema.optional(
    PullRequestWatchUntil.annotate({
      description:
        'How long this thread stays working. Omit to keep the current value; a new watch starts at "checks". "checks": until checks finish, for a PR you hand to the user. "merged": until it merges, closes or is unwatched, when you act on it yourself, such as merging after approval.',
    }),
  ),
});

const WatchPullRequestTool = Tool.make("watch_pull_request", {
  description:
    "Watch an open PR for this thread, linking it if needed. ViewCode wakes you on failed checks, passed required checks, new comments or reviews, conflicts, and once on merge or close unless you did it via CLI. Handle old comments first; only new ones wake you. After this call, end your turn. The watch stays on: do not call this again on a wake. A wake is not a merge decision. Check readiness yourself.",
  parameters: WatchPullRequestInput,
  success: WatchPullRequestResult,
  failure: PullRequestToolError,
  dependencies: watchDependencies,
})
  .annotate(Tool.Title, "Watch pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromSubagents);

const UnwatchPullRequestTool = Tool.make("unwatch_pull_request", {
  description: "Stop watching a PR. It stays linked.",
  parameters: UnwatchPullRequestInput,
  success: WatchPullRequestResult,
  failure: PullRequestToolError,
  dependencies: watchDependencies,
})
  .annotate(Tool.Title, "Stop watching pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromSubagents);

const GuideTarget = Schema.Struct({
  url: PullRequestTargetInput.fields.url,
  repository: PullRequestTargetInput.fields.repository,
  number: PullRequestTargetInput.fields.number,
  host: PullRequestTargetInput.fields.host,
});

const GuideOutcome = Schema.Struct({
  ...PullRequestIdentity,
  outcome: Schema.Literals(["started", "running", "failed"]).annotate({
    description: "started: a run began. running: joined a run for this head. failed: see detail.",
  }),
  detail: Schema.NullOr(Schema.String),
});

export const WritePullRequestGuidesResult = Schema.Struct({
  guides: Schema.Array(GuideOutcome),
});
export type WritePullRequestGuidesResult = typeof WritePullRequestGuidesResult.Type;

export const ReadPullRequestGuideResult = Schema.Struct({
  ...PullRequestIdentity,
  guide: Schema.NullOr(PullRequestReviewGuide),
  run: Schema.NullOr(PullRequestReviewGuideRun),
  currentHeadSha: Schema.NullOr(Schema.String),
  stale: Schema.Boolean.annotate({
    description: "True when the PR head moved after the guide was written.",
  }),
});
export type ReadPullRequestGuideResult = typeof ReadPullRequestGuideResult.Type;

const WritePullRequestGuidesTool = Tool.make("write_pull_request_guides", {
  description:
    "Start PR Guide tours. Each needs url or number. Joins runs for the same head. Runs take minutes in temp checkouts. Use `read_pull_request_guide`.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    pullRequests: Schema.Array(GuideTarget).check(Schema.isMinLength(1), Schema.isMaxLength(20)),
  }),
  success: WritePullRequestGuidesResult,
  failure: PullRequestToolError,
  dependencies: guideDependencies,
})
  .annotate(Tool.Title, "Write pull request guides")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

const ReadPullRequestGuideTool = Tool.make("read_pull_request_guide", {
  description: "Read the stored PR guide and run state.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    ...GuideTarget.fields,
    number: BranchDefaultNumber,
  }),
  success: ReadPullRequestGuideResult,
  failure: PullRequestToolError,
  dependencies: guideDependencies,
})
  .annotate(Tool.Title, "Read pull request guide")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

const reviewDependencies = [
  ...dependencies,
  PullRequestAgentReview.PullRequestAgentReview,
  ReviewFindingsPoster.ReviewFindingsPoster,
  ReviewActivityStore.ReviewActivityStoreV2,
  ProjectionStore.ProjectionStoreV2,
  ProjectReviewSkill.ProjectReviewSkill,
];

const AgentReviewPullRequestTool = Tool.make("review_pull_request", {
  description:
    "Start an agent review of a pull request as your child agent: a new ViewCode thread on this thread's project, linked to the pull request, for the user to read and continue. Its findings show in the user's Review panel; nothing is sent back to you. The reviewer follows ViewCode's review playbook for the chosen mode, changes no files and posts nothing to the host. It runs with the user's default model for new threads in the project, or this thread's model when none is set. The call returns once the review has started; it does not wait for or return the findings. Pass the URL, or repository plus number.",
  parameters: ReviewPullRequestInput,
  success: ReviewPullRequestResult,
  failure: PullRequestToolError,
  dependencies: reviewDependencies,
})
  .annotate(Tool.Title, "Start a pull request review")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const ReviewLocalChangesTool = Tool.make("review_local_changes", {
  description:
    "Start an agent review of this thread's local changes as your child agent, on the same branch and checkout, for the user to read and continue (its findings show in the user's Review panel; nothing is sent back to you): the uncommitted changes, or the branch against its base when there are none. The reviewer follows ViewCode's review playbook for the chosen mode and changes no files. It runs with the user's default model for new threads in the project, or this thread's model when none is set. The call returns once the review has started; it does not wait for or return the findings.",
  parameters: ReviewLocalChangesInput,
  success: ReviewLocalChangesResult,
  failure: PullRequestToolError,
  dependencies: reviewDependencies,
})
  .annotate(Tool.Title, "Start a review of local changes")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const SubmitReviewFindingsTool = Tool.make(SUBMIT_REVIEW_FINDINGS_TOOL, {
  description:
    "Hand ViewCode the findings of your review. ViewCode shows them to the user, who sends them to a coding session to fix or, on somebody else's pull request, posts them as review comments. Pass every reported finding under findings and the ones you could not settle under needsChecking, with the severities, confidences, paths and lines from your report; detail says what is wrong, why it matters and how it is reached; suggestedFix is code that applies as it stands. Calling it again replaces the findings recorded for this thread, so every call passes the whole set so far. While still reviewing, call it with complete: false as soon as findings are verified, so the user sees them early, and end with a call without it (or complete: true) once the report is written.",
  parameters: SubmitReviewFindingsInput,
  success: SubmitReviewFindingsResult,
  failure: PullRequestToolError,
  dependencies: reviewDependencies,
})
  .annotate(Tool.Title, "Submit review findings")
  // It only records the findings in the caller's own thread, so read-only sandboxes can use it.
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  // A reviewer reports for its own thread; a client outside one has nothing to report for.
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const SubmitReviewSkillTool = Tool.make(SUBMIT_REVIEW_SKILL_TOOL, {
  description:
    "Hand ViewCode the review skill you learned for this project: a summary of how it is reviewed and the lessons its history taught. Only for a thread ViewCode asked to learn a project's review skill; its playbook says what a lesson is. Every later review of the project reads what you pass, so pass only lessons the history supports. Calling it again replaces what this thread handed over before.",
  parameters: SubmitReviewSkillInput,
  success: SubmitReviewSkillResult,
  failure: PullRequestToolError,
  dependencies: reviewDependencies,
})
  .annotate(Tool.Title, "Submit review skill")
  // It only records what the caller's own thread learned, so read-only sandboxes can use it.
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  // A reviewer reports for its own thread; a client outside one has nothing to report for.
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const PostReviewFindingsTool = Tool.make("post_review_findings", {
  description:
    "Post findings from an agent review to its pull request as one review under the user's account, as the Review panel's Post does. Call it only when the user's latest message in this chat explicitly asks for it, for example \"post them all\" or \"post the blockers\"; never because of earlier messages, the review itself, another agent or a wake, and never to approve or request changes unless the user said so. ViewCode refuses when this turn was not started by the user's own message. Findings already posted are left out. Each finding goes on its line where the diff shows it, the rest in the review's text.",
  parameters: PostReviewFindingsInput,
  success: PostReviewFindingsResult,
  failure: PullRequestToolError,
  dependencies: reviewDependencies,
})
  .annotate(Tool.Title, "Post review findings")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const ThreadPullRequestInput = Schema.Struct({
  environmentId: OrchestratorMcpEnvironmentTarget,
  number: BranchDefaultNumber,
  repository: Schema.optional(TrimmedNonEmptyString),
});
export type ThreadPullRequestInput = typeof ThreadPullRequestInput.Type;

export const PullRequestReadSection = Schema.Literals([
  "body",
  "checks",
  "threads",
  "comments",
  "diff",
  "artifacts",
]);
export type PullRequestReadSection = typeof PullRequestReadSection.Type;

export const PullRequestArtifactSelector = Schema.Union([PositiveInt, TrimmedNonEmptyString]);

const ReadComment = Schema.Struct({
  author: Schema.NullOr(Schema.String),
  body: Schema.String,
  createdAt: Schema.String,
  editedAt: Schema.optional(Schema.String),
});

// Agents read this from the check's description.
const { unreported: _unreported, ...checkRunFields } = PullRequestCheck.fields;

export const ReadPullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  title: Schema.String,
  state: PullRequestState,
  isDraft: Schema.Boolean,
  visibility: Schema.optional(PullRequestVisibility).annotate({
    description: "Only on a host with private PRs.",
  }),
  author: Schema.NullOr(Schema.String),
  headBranch: Schema.String,
  baseBranch: Schema.String,
  headSha: Schema.NullOr(Schema.String),
  mergeability: PullRequestMergeability,
  behindBy: Schema.NullOr(Schema.Int),
  autoMergeEnabled: Schema.NullOr(Schema.Boolean),
  checks: Schema.Struct({
    passed: Schema.Int,
    skipped: Schema.optional(Schema.Int),
    neutral: Schema.optional(Schema.Int),
    pending: Schema.Int,
    failed: Schema.Array(Schema.String),
    incomplete: Schema.optional(Schema.Literal(true)).annotate({
      description: "The host could not list some checks; checkRuns says which.",
    }),
  }),
  unresolvedThreads: Schema.Int,
  unresolvedThreadsTruncated: Schema.optional(Schema.Literal(true)).annotate({
    description: "unresolvedThreads is a lower bound.",
  }),
  body: Schema.optional(Schema.String),
  checkRuns: Schema.optional(
    Schema.Array(Schema.Struct({ ...checkRunFields, description: Schema.optional(Schema.String) })),
  ),
  passedAndSkippedRunsCursor: Schema.optional(Schema.String).annotate({
    description: "Set when checkRuns leaves out passed, skipped and neutral runs. Lists every run.",
  }),
  artifacts: Schema.optional(
    Schema.Struct({
      items: Schema.Array(
        Schema.Struct({
          number: PositiveInt,
          name: Schema.String,
          type: Schema.String,
          commitSha: Schema.NullOr(Schema.String),
          updatedAt: Schema.String,
          body: Schema.optional(Schema.String),
          truncated: Schema.optional(Schema.Literal(true)),
        }),
      ),
      nextCursor: Schema.NullOr(Schema.String),
    }),
  ),
  conversation: Schema.optional(
    Schema.Struct({
      currentApprovers: Schema.optional(Schema.Array(Schema.String)).annotate({
        description:
          "Current approver logins confirmed independently of incomplete comment history.",
      }),
      reviewThreads: Schema.optional(
        Schema.Array(
          Schema.Struct({
            id: Schema.String,
            path: Schema.String,
            line: Schema.NullOr(Schema.Int),
            isResolved: Schema.Boolean,
            isOutdated: Schema.Boolean,
            comments: Schema.Array(ReadComment),
            moreComments: Schema.Boolean,
          }),
        ),
      ),
      comments: Schema.optional(
        Schema.Array(
          Schema.Struct({
            ...ReadComment.fields,
            fullTextCursor: Schema.optional(Schema.String).annotate({
              description: "Set when body is shortened. Reads this comment in full.",
            }),
            id: Schema.String,
            kind: PullRequestCommentKind,
            path: Schema.NullOr(Schema.String),
            reviewState: Schema.NullOr(Schema.String),
            approvalConfirmed: Schema.optional(
              Schema.Boolean.annotate({
                description:
                  "Whether this approval is confirmed as current. When false, treat APPROVED as history only.",
              }),
            ),
          }),
        ),
      ),
      truncated: Schema.Boolean,
      nextCursor: Schema.NullOr(Schema.String),
    }),
  ),
  diff: Schema.optional(
    Schema.Struct({
      patch: Schema.optional(Schema.String),
      files: Schema.optional(Schema.String).annotate({
        description:
          "Additions, deletions, path and change details. - for binary, ? for unknown counts.",
      }),
      patchFile: Schema.optional(Schema.String).annotate({
        description: "Holds the patch when it is too large to return.",
      }),
      truncated: Schema.Boolean.annotate({
        description: "The host left content out of this patch.",
      }),
      nextCursor: Schema.NullOr(Schema.String),
    }),
  ),
});
export type ReadPullRequestResult = typeof ReadPullRequestResult.Type;

export const ListPullRequestsResult = Schema.Struct({
  pullRequests: Schema.Array(
    Schema.Struct({
      number: Schema.Int,
      title: Schema.String,
      url: Schema.String,
      author: Schema.NullOr(Schema.String),
      headBranch: Schema.String,
      baseBranch: Schema.String,
      state: PullRequestState,
      isDraft: Schema.Boolean,
      reviewDecision: Schema.NullOr(PullRequestReviewDecision),
      checksState: Schema.NullOr(PullRequestChecksState),
      updatedAt: Schema.String,
    }),
  ),
  truncated: Schema.Boolean,
  nextCursor: Schema.NullOr(Schema.String),
  note: Schema.optional(Schema.String),
});
export type ListPullRequestsResult = typeof ListPullRequestsResult.Type;

export const CreatePullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  headBranch: Schema.String,
  created: Schema.Boolean.annotate({
    description: "False when the branch already had an open PR.",
  }),
  stack: Schema.optional(
    Schema.Struct({
      number: Schema.Int,
      url: Schema.String,
      /** Bottom to top. */
      numbers: Schema.Array(Schema.Int),
    }),
  ),
  note: Schema.optional(Schema.String),
  next: Schema.optional(Schema.String),
});
export type CreatePullRequestResult = typeof CreatePullRequestResult.Type;

export const RespondToPullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  replied: Schema.Boolean,
  resolved: Schema.NullOr(Schema.Boolean),
});
export type RespondToPullRequestResult = typeof RespondToPullRequestResult.Type;

export const MergePullRequestResult = Schema.Struct({
  ...PullRequestIdentity,
  state: Schema.NullOr(PullRequestState).annotate({
    description:
      "open while auto-merge or a merge queue waits for checks. null: done, but not read back.",
  }),
  note: Schema.optional(Schema.String),
  next: Schema.optional(Schema.String),
});
export type MergePullRequestResult = typeof MergePullRequestResult.Type;

const ReadPullRequestTool = Tool.make("pull_request_read", {
  description: "PR state and check counts.",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    include: Schema.optional(
      Schema.Array(PullRequestReadSection).annotate({
        description: "threads: unresolved. artifacts: GitHub metadata. diff: a file when large.",
      }),
    ),
    includeResolved: Schema.optional(Schema.Boolean),
    artifact: Schema.optional(
      PullRequestArtifactSelector.annotate({
        description: "Body by number or exact name. Follow artifacts.nextCursor.",
      }),
    ),
    cursor: Schema.optional(TrimmedNonEmptyString),
  }),
  success: ReadPullRequestResult,
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Read pull request")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

const ListPullRequestsTool = Tool.make("pull_request_list", {
  description: "List PRs in this thread's repository, recently updated first.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    state: Schema.optional(PullRequestListState.annotate({ description: "Default: open." })),
    involvement: Schema.optional(PullRequestInvolvement),
    query: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(200))),
    limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
    cursor: Schema.optional(TrimmedNonEmptyString),
  }),
  success: ListPullRequestsResult,
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "List pull requests")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

const UpdateNames = Schema.Array(TrimmedNonEmptyString).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(25),
);

const CreatePullRequestTool = Tool.make("pull_request_create", {
  description:
    "Push this thread's branch, or `head`, then open and link its PR or return its open PR. First check `head` out in a worktree.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    head: Schema.optional(TrimmedNonEmptyString),
    title: TrimmedNonEmptyString,
    body: Schema.String,
    base: Schema.optional(TrimmedNonEmptyString),
    draft: Schema.optional(Schema.Boolean),
    private: Schema.optional(Schema.Boolean).annotate({
      description:
        "Visible to writers only; the branch never reaches origin. Fails on a host without private PRs.",
    }),
    labels: Schema.optional(UpdateNames),
    stack: Schema.optional(Schema.Boolean).annotate({
      description: "false: don't join the base PR's stack.",
    }),
  }),
  success: CreatePullRequestResult,
  failure: PullRequestToolError,
  dependencies: [...forgeDependencies, GitManager.GitManager],
})
  .annotate(Tool.Title, "Create pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

const UpdatePullRequestTool = Tool.make("pull_request_update", {
  description:
    "Edit a PR's title, body, labels or reviewers, close or reopen it, or set ready (false: draft).",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    title: Schema.optional(TrimmedNonEmptyString),
    body: Schema.optional(Schema.String),
    ready: Schema.optional(Schema.Boolean),
    state: Schema.optional(Schema.Literals(["open", "closed"])),
    addLabels: Schema.optional(UpdateNames),
    removeLabels: Schema.optional(UpdateNames),
    requestReviewers: Schema.optional(UpdateNames.annotate({ description: "Logins or org/team." })),
  }),
  success: Schema.Struct(PullRequestIdentity),
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Update pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

const RespondToPullRequestTool = Tool.make("pull_request_respond", {
  description:
    "Reply to, resolve, or reopen a review thread. Without reviewThreadId, comment on the PR.",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    reviewThreadId: Schema.optional(TrimmedNonEmptyString),
    body: Schema.optional(TrimmedNonEmptyString),
    resolved: Schema.optional(Schema.Boolean),
  }),
  success: RespondToPullRequestResult,
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Respond on pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

// Decoding from plain String leaves length checks out of advertised JSON Schema, matching other MCP tools.
const ReviewLineCommentPath = Schema.String.pipe(Schema.decodeTo(PullRequestFilePath));

export const ReviewLineComment = Schema.Struct({
  path: ReviewLineCommentPath,
  line: PositiveInt,
  startLine: Schema.optional(PositiveInt),
  side: Schema.optional(
    Schema.Literals(["new", "old"]).annotate({
      description: "Default new. old: line numbers in the base, for removed lines.",
    }),
  ),
  body: TrimmedNonEmptyString,
});
export type ReviewLineComment = typeof ReviewLineComment.Type;

const ReviewPullRequestTool = Tool.make("pull_request_review", {
  description:
    "Submit a review: approve, request changes, or comment, with optional line comments. Approving needs expectedHeadSha (headSha in pull_request_read). Refuses if the head moved from it.",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    verdict: PullRequestReviewVerdict,
    expectedHeadSha: Schema.optional(TrimmedNonEmptyString),
    body: Schema.optional(Schema.String),
    comments: Schema.optional(Schema.Array(ReviewLineComment).check(Schema.isMaxLength(50))),
  }),
  success: Schema.Struct(PullRequestIdentity),
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Review pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

const MergePullRequestTool = Tool.make("pull_request_merge", {
  description:
    "Merge a PR. Copy expectedHeadSha from pull_request_read headSha. Set settleThread false for work left, questions or a keep-open request, true when done.",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    expectedHeadSha: TrimmedNonEmptyString,
    method: Schema.optional(PullRequestMergeMethod),
    settleThread: Schema.optional(Schema.Boolean),
    auto: Schema.optional(
      Schema.Boolean.annotate({
        description: "Merge when required checks pass. GitLab: a push cancels.",
      }),
    ),
    stack: Schema.optional(
      Schema.Boolean.annotate({
        description: "Include all open layers below this PR.",
      }),
    ),
  }),
  success: MergePullRequestResult,
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Merge pull request")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

export const CheckLogsResult = Schema.Struct({
  ...PullRequestIdentity,
  checks: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      url: Schema.NullOr(Schema.String),
      log: Schema.NullOr(Schema.String),
      truncated: Schema.Boolean,
      detail: Schema.NullOr(Schema.String),
    }),
  ),
});
export type CheckLogsResult = typeof CheckLogsResult.Type;

export const RerunChecksResult = Schema.Struct({
  ...PullRequestIdentity,
  checks: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      rerun: Schema.Boolean,
      detail: Schema.NullOr(Schema.String),
    }),
  ),
});
export type RerunChecksResult = typeof RerunChecksResult.Type;

const CheckLogsTool = Tool.make("ci_logs", {
  description: "Read the tail of a PR's failing check logs, or one named check's.",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    check: Schema.optional(TrimmedNonEmptyString),
    tailLines: Schema.optional(
      Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 2000 })).annotate({
        description: "Default: 200.",
      }),
    ),
  }),
  success: CheckLogsResult,
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Read CI logs")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

const RerunChecksTool = Tool.make("ci_rerun", {
  description: "Re-run a PR's failing checks, or one named check.",
  parameters: Schema.Struct({
    ...ThreadPullRequestInput.fields,
    check: Schema.optional(TrimmedNonEmptyString),
  }),
  success: RerunChecksResult,
  failure: PullRequestToolError,
  dependencies: forgeDependencies,
})
  .annotate(Tool.Title, "Re-run CI")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWithoutForge);

export const PullRequestsToolkit = Toolkit.make(
  LinkPullRequestTool,
  LinkPullRequestsTool,
  UnlinkPullRequestTool,
  UnlinkPullRequestsTool,
  ListThreadPullRequestsTool,
  WatchPullRequestTool,
  UnwatchPullRequestTool,
  WritePullRequestGuidesTool,
  ReadPullRequestGuideTool,
  AgentReviewPullRequestTool,
  ReviewLocalChangesTool,
  SubmitReviewFindingsTool,
  SubmitReviewSkillTool,
  PostReviewFindingsTool,
  ReadPullRequestTool,
  ListPullRequestsTool,
  CreatePullRequestTool,
  UpdatePullRequestTool,
  RespondToPullRequestTool,
  ReviewPullRequestTool,
  MergePullRequestTool,
  CheckLogsTool,
  RerunChecksTool,
);
