import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PullRequestDetailView } from "@t3tools/contracts/pullRequest";
import { SourceControlProviderKind } from "@t3tools/contracts/sourceControl";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import {
  DEFAULT_CLIENT_SETTINGS,
  DEFAULT_UNIFIED_SETTINGS,
  type UnifiedSettings,
} from "@t3tools/contracts/settings";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { render } from "../../../test/render";

const { newThread, prepareThread, refresh, Wrapper } = vi.hoisted(() => ({
  newThread: vi.fn(),
  prepareThread: vi.fn(),
  refresh: vi.fn(),
  Wrapper: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("@effect/atom-react", () => ({ useAtomValue: () => [] }));
vi.mock("~/state/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/state/server")>()),
  primaryServerKeybindingsAtom: {},
}));
vi.mock("~/state/entities", () => ({ useProjects: () => [], useServerConfigs: () => new Map() }));
vi.mock("~/state/environments", () => ({
  useEnvironments: () => ({ environments: [] }),
  usePrimaryEnvironmentId: () => EnvironmentId.make("env-1"),
}));
vi.mock("~/hooks/useSettings", () => ({
  useEnvironmentSettings: (_: unknown, select: (settings: UnifiedSettings) => unknown) =>
    select(DEFAULT_UNIFIED_SETTINGS),
  useClientSettings: (select: (settings: typeof DEFAULT_CLIENT_SETTINGS) => unknown) =>
    select(DEFAULT_CLIENT_SETTINGS),
}));
vi.mock("~/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
vi.mock("~/hooks/useHandleNewThread", () => ({ useNewThreadHandler: () => newThread }));
vi.mock("~/state/sourceControlActions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/state/sourceControlActions")>()),
  usePreparePullRequestThreadAction: () => ({ run: prepareThread, isAllowed: true }),
}));
vi.mock("~/state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));
vi.mock("~/state/pullRequests", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/state/pullRequests")>();
  const { AsyncResult, Atom } = await import("effect/reactivity");
  const activity = { reviewThreads: [], comments: [], commentsTruncated: false };
  return {
    ...actual,
    pullRequestEnvironment: {
      ...actual.pullRequestEnvironment,
      detail: () => "detail",
      // Fix findings reads the activity on demand when its tab never loaded it.
      activity: () => Atom.make(AsyncResult.success(activity)),
    },
    usePullRequestTurnRefresh: () => 0,
    useSharedPullRequestSummary: () => null,
  };
});
vi.mock("~/state/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/state/session")>()),
  readEnvironmentScope: () => true,
  useEnvironmentScope: () => true,
}));
vi.mock("~/state/vcs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/state/vcs")>();
  return { ...actual, vcsEnvironment: { ...actual.vcsEnvironment, listRefs: () => null } };
});
vi.mock("~/state/query", () => ({
  useEnvironmentQuery: (query: string) => ({
    data: query === "detail" ? detail : null,
    isPending: false,
    isSuccess: true,
    error: null,
    refresh,
  }),
}));
vi.mock("~/state/usePullRequestStack", () => ({
  usePullRequestStack: () => ({
    data: null,
    isSuccess: true,
    isPending: false,
    error: null,
    refresh,
  }),
}));
vi.mock("../ui/toast", () => ({ toastManager: { add: vi.fn(), update: vi.fn(), close: vi.fn() } }));
vi.mock("./PullRequestMarkdown", () => ({
  PullRequestMarkdownContext: Wrapper,
  PullRequestMarkdown: () => null,
}));
vi.mock("~/browser/useOpenLink", () => ({ useOpenLink: () => vi.fn() }));
vi.mock("./PullRequestThreadLinks", () => ({ PullRequestThreadLinks: () => null }));
vi.mock("./PullRequestAgentReviewDialog", () => ({
  PullRequestAgentReviewDialog: () => null,
  createReviewStartedHandler: () => vi.fn(),
}));
vi.mock("../chat/useReviewFindingsSource", () => ({
  usePullRequestReviewFindings: () => ({
    source: null,
    posted: new Map(),
    running: null,
    openCount: 0,
  }),
}));
vi.mock("./PullRequestSummaryTab", () => ({
  PullRequestSummaryTab: ({
    onFixFinding,
  }: ComponentProps<typeof import("./PullRequestSummaryTab").PullRequestSummaryTab>) => (
    <button
      onClick={() =>
        onFixFinding?.({
          kind: "check",
          check: { name: "Unit tests", status: "failure", description: "Test failed", url: null },
        })
      }
    >
      Fix check
    </button>
  ),
}));
// This service test supplies its own Code tab; no browser worker is needed.
vi.mock("../DiffWorkerPoolProvider", () => ({ DiffWorkerPoolProvider: Wrapper }));
vi.mock("./PullRequestCodeTab", () => ({
  default: ({
    onAddToAgentSelection,
  }: ComponentProps<typeof import("./PullRequestCodeTab").default>) => (
    <button
      onClick={() =>
        onAddToAgentSelection?.({
          request: "Fix this line",
          comment: {
            id: "note-1",
            sectionId: "file:a.ts",
            sectionTitle: "a.ts",
            filePath: "a.ts",
            startIndex: 0,
            endIndex: 0,
            rangeLabel: "L1",
            text: "Please fix",
            diff: "+broken()",
          },
        })
      }
    >
      Add to agent
    </button>
  ),
}));

import { PullRequestDetailPanel } from "./PullRequestDetailPanel";
import { pullRequestPanelContext } from "./pullRequestDetail.logic";

const detail: PullRequestDetailView = {
  provider: SourceControlProviderKind.make("github"),
  projectId: ProjectId.make("project"),
  projectTitle: "Project",
  workspaceRoot: "/workspace",
  repository: "owner/repo",
  number: 1,
  title: "Test pull request",
  body: "Original description",
  url: "https://github.com/owner/repo/pull/1",
  author: { login: "author", name: null, avatarUrl: null },
  viewer: "author",
  state: "open",
  isDraft: false,
  mergeability: "conflicting",
  additions: 1,
  deletions: 0,
  changedFiles: 1,
  headBranch: "feature",
  baseBranch: "main",
  createdAt: "2026-09-01T00:00:00Z",
  updatedAt: "2026-09-01T00:00:00Z",
  mergedAt: null,
  closedAt: null,
  reviewers: [],
  labels: [],
  checks: [{ name: "Unit tests", status: "success", description: null, url: null }],
  comments: [],
  commentCount: 0,
  commentsTruncated: false,
  reviewThreads: [],
  commits: [],
  mergeCapabilities: { merge: false, squash: false, rebase: false },
  capabilities: {
    diff: true,
    comment: false,
    search: true,
    actions: [],
    mergeMethods: [],
    review: { inlineComment: false, reply: false, resolve: false, verdicts: [] },
    reviewers: { request: false, listCandidates: false },
    edit: { changeRequest: true, comment: false },
  },
  viewerPermissions: {
    actions: [],
    comment: false,
    resolve: false,
    verdicts: [],
    requestReviewers: false,
  },
};

const threadRef: ScopedThreadRef = {
  environmentId: EnvironmentId.make("env-1"),
  threadId: ThreadId.make("thread-1"),
};
const draftId = DraftId.make("draft-1");
const newDraftId = DraftId.make("new-draft");

// The mocked modules and stores are shared by the whole file, so every test starts by
// resetting them.
function setup() {
  useComposerDraftStore.setState({ draftsByThreadKey: {} });
  const threadId = ThreadId.make("new-thread");
  newThread.mockReset().mockImplementation(async (projectRef: ScopedProjectRef) => {
    // The real handler stores the draft; a checkout whose draft has gone counts as cancelled.
    useComposerDraftStore.getState().setProjectDraftThreadId(projectRef, newDraftId, { threadId });
    return { draftId: newDraftId, threadId };
  });
  prepareThread.mockReset().mockResolvedValue({
    _tag: "Success",
    value: { branch: "feature", worktreePath: "/workspace/pr", pullRequest: { url: detail.url } },
  });
}

async function click(label: string) {
  if (["Ask a question", "Explain this PR"].includes(label) || label.startsWith("Fix findings")) {
    await page.getByRole("button", { name: "More pull request actions" }).click();
    // Menu items carry a description under their label.
    await page.getByRole("menuitem", { name: new RegExp(`^${label}`) }).click();
    return;
  }
  await page.getByRole("button", { name: label, exact: true }).click();
}

const actions = [
  "Resolve conflicts",
  "Ask a question",
  "Explain this PR",
  "Fix findings in this thread",
  "Fix check",
  "Add to agent",
];

// The surface ChatView opens for `detail`, and the thread states it can be opened beside. The
// context prop is derived here the way ChatView derives it, so a wrong answer from the thread's
// link list fails these cases rather than only a hand-picked prop.
const surface = { projectId: detail.projectId, repository: detail.repository, number: 1 };
const link = (number: number, source: ThreadPullRequestLink["source"]): ThreadPullRequestLink => ({
  host: "github.com",
  repository: detail.repository,
  number,
  url: `https://github.com/${detail.repository}/pull/${number}`,
  source,
  linkedAt: "2026-09-01T00:00:00Z",
  snapshot: null,
  stack: null,
});
const stackThread = {
  projectId: detail.projectId,
  pullRequests: [link(3, "manual"), link(2, "stack"), link(1, "stack")],
  // The server's one-slot field names the top layer; the panel shows the bottom one.
  linkedPullRequest: { ...surface, number: 3, url: link(3, "manual").url },
};
const unrelatedThread = {
  projectId: detail.projectId,
  pullRequests: [link(9, "created")],
  linkedPullRequest: { ...surface, number: 9, url: link(9, "created").url },
};

describe.each([
  ["own PR, a lower layer of the thread's stack", stackThread, threadRef],
  ["another PR beside the current thread", unrelatedThread, threadRef],
  ["PR beside an unsent draft", null, draftId],
  ["standalone PR page", null, undefined],
] as const)("%s", (_name, thread, target) => {
  const context = thread ? pullRequestPanelContext(thread, surface) : "page";

  function renderPanel() {
    return render(
      <PullRequestDetailPanel
        environmentId={threadRef.environmentId}
        reference={detail}
        context={context}
        {...(target ? { composerDraftTarget: target, threadRef } : {})}
        shortcutsEnabled={false}
        getShortcutContext={() => ({
          terminalFocus: false,
          terminalOpen: false,
          previewFocus: false,
          previewOpen: false,
          isWeb: true,
          isDesktop: false,
        })}
      />,
    );
  }

  it(`${thread === stackThread ? "hides" : "offers"} the checkout`, async () => {
    setup();
    await using _screen = await renderPanel();
    await expect.element(page.getByText("Test pull request").first()).toBeVisible();
    expect(page.getByRole("button", { name: "Check out" }).elements()).toHaveLength(
      thread === stackThread ? 0 : 1,
    );
  });

  it.each(actions)("%s writes to the correct composer", async (action) => {
    setup();
    if (target) useComposerDraftStore.getState().setPrompt(target, "Keep my draft");
    await using _screen = await renderPanel();
    if (action === "Add to agent") await click("Code");
    await click(target ? action : action.replace("in this thread", "in a thread"));
    const composerDraft = () =>
      useComposerDraftStore.getState().getComposerDraft(target ?? newDraftId);
    await vi.waitFor(() => {
      const draft = composerDraft();
      if (action === "Resolve conflicts") expect(draft?.prompt).toContain("resolve every conflict");
      else if (action === "Fix check") expect(draft?.prompt).toContain("Fix the failing check");
      else if (action.startsWith("Fix findings"))
        expect(draft?.prompt).toContain("Fix the actionable findings");
      else expect(draft?.reviewComments?.length).toBeGreaterThan(0);
    });
    const draft = composerDraft();
    if (action === "Add to agent") {
      expect(draft?.prompt).toContain("Fix this line");
      expect(draft?.reviewComments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: `pull-request-selection:${detail.url}:note-1`,
            diff: "+broken()",
          }),
        ]),
      );
    }
    if (target) {
      expect(draft?.prompt).toContain("Keep my draft");
      expect(newThread).not.toHaveBeenCalled();
      expect(prepareThread).not.toHaveBeenCalled();
    } else {
      expect(newThread).toHaveBeenCalled();
    }
  });
});
