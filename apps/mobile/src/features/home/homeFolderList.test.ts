import type { EnvironmentThreadShell } from "@t3tools/client-runtime/viewcodeThread";

import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, ThreadId, TurnId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import {
  buildHomeFolderList,
  countHomeStatusFilters,
  isHomeListedThread,
  resolveHomeAgentModelLabel,
  resolveHomeAgentStatus,
  toggleLeadExpansion,
  type HomeFolderListItem,
  type LeadExpansion,
} from "./homeFolderList";
import { buildHomeProjectScopes } from "./homeThreadList";
import type { PendingDraftTask, PendingNewTask } from "../../state/pending-new-tasks-model";

const ENV = EnvironmentId.make("env");
const NOW = "2026-06-10T00:00:00.000Z";

function project(id: string, title: string): EnvironmentProject {
  return {
    environmentId: ENV,
    id: ProjectId.make(id),
    title,
    workspaceRoot: `/workspaces/${id}`,
    repositoryIdentity: null,
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
  };
}

function thread(
  id: string,
  projectId: string,
  input: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  return {
    environmentId: ENV,
    id: ThreadId.make(id),
    projectId: ProjectId.make(projectId),
    title: id,
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    pullRequests: [],
    latestTurn: null,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    archivedAt: null,
    session: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...input,
    settledOverride: input.settledOverride ?? null,
    settledAt: input.settledAt ?? null,
  };
}

const child = (id: string, parent: string, input: Partial<EnvironmentThreadShell> = {}) =>
  thread(id, "app", { parentThreadId: ThreadId.make(parent), ...input });

const settled = { settledOverride: "settled", settledAt: "2026-06-05T00:00:00.000Z" } as const;

const scopes = buildHomeProjectScopes({
  projects: [project("app", "App"), project("docs", "Docs")],
  environmentId: null,
  projectGroupingMode: "separate",
});

function build(
  threads: EnvironmentThreadShell[],
  options: {
    readonly searchQuery?: string;
    readonly collapsedFolderKeys?: string[];
    readonly expandedLeadKeys?: string[];
    readonly expandedSettledFolderKeys?: string[];
    readonly onlyScope?: (typeof scopes)[number];
    readonly statusFilter?: "all" | "working" | "needs-you";
    readonly pendingTasks?: PendingNewTask[];
  } = {},
) {
  return buildHomeFolderList({
    threads,
    scopes: options.onlyScope ? [options.onlyScope] : scopes,
    projectScoped: options.onlyScope !== undefined,
    pendingTasks: options.pendingTasks ?? [],
    environmentId: null,
    searchQuery: options.searchQuery ?? "",
    ...(options.statusFilter ? { statusFilter: options.statusFilter } : {}),
    now: NOW,
    collapsedFolderKeys: new Set(options.collapsedFolderKeys),
    expandedLeadKeys: new Set(options.expandedLeadKeys?.map((id) => `${ENV}:${id}`)),
    expandedSettledFolderKeys: new Set(options.expandedSettledFolderKeys),
    snoozedShelfExpanded: false,
  });
}

/** Compact picture of the list: one string per row. */
function describeRows(items: readonly HomeFolderListItem[]): string[] {
  return items.map((item) => {
    switch (item.type) {
      case "folder-header":
        return `folder ${item.title} (${item.count})${item.expanded ? "" : " closed"}`;
      case "folder-lead":
        return `lead ${item.entry.item.thread.id}${item.entry.item.variant === "slim" ? " slim" : ""}${item.foldedAgentCount > 0 ? ` (${item.foldedAgentCount} agents)` : ""}`;
      case "folder-agents":
        return `agents ${item.agentCount}${item.expanded ? " open" : ""}${item.needsYouCount > 0 ? ` needs-you ${item.needsYouCount}` : ""}${item.muted ? " muted" : ""}`;
      case "folder-child":
        return `${"  ".repeat(item.depth)}child ${item.thread.id} ${item.status}`;
      case "folder-agent-group":
        return `[${item.group}]`;
      case "folder-agents-done":
        return `[done ${item.count}${item.expanded ? " open" : ""}]`;
      case "folder-settled":
        return `settled ${item.count}${item.expanded ? " open" : ""}`;
      case "v2-pending":
        return `pending ${item.pendingTask.key}`;
      case "v2-snoozed-shelf":
        return `snoozed ${item.count}`;
    }
  });
}

describe("buildHomeFolderList", () => {
  it("groups leads into project folders with their agents behind a disclosure", () => {
    const threads = [
      thread("lead", "app"),
      child("worker", "lead", { session: sessionWith("running") }),
      child("helper", "worker"),
      thread("notes", "docs"),
    ];
    expect(describeRows(build(threads).items)).toEqual([
      "folder App (1)",
      "lead lead",
      "agents 2",
      "folder Docs (1)",
      "lead notes",
    ]);
    expect(describeRows(build(threads, { expandedLeadKeys: ["lead"] }).items)).toEqual([
      "folder App (1)",
      "lead lead",
      "agents 2 open",
      "  child worker working",
      "    child helper stopped",
      "folder Docs (1)",
      "lead notes",
    ]);
  });

  it("collapses a folder to its header and hides empty folders", () => {
    expect(
      describeRows(build([thread("lead", "app")], { collapsedFolderKeys: [scopes[0]!.key] }).items),
    ).toEqual(["folder App (1) closed"]);
  });

  it("keeps a settled lead's tree together in a collapsed Settled row", () => {
    const threads = [
      thread("open", "app"),
      thread("done", "app", settled),
      child("broke", "done", { session: sessionWith("error") }),
    ];
    expect(describeRows(build(threads).items)).toEqual([
      "folder App (1)",
      "lead open",
      "settled 1",
    ]);
    expect(
      describeRows(build(threads, { expandedSettledFolderKeys: [scopes[0]!.key] }).items),
    ).toEqual([
      "folder App (1)",
      "lead open",
      "settled 1 open",
      "lead done slim",
      "agents 1 muted",
    ]);
  });

  // ViewCode: web keeps a settled tree out of Settled while any agent in it works or waits.
  it("lists a settled lead with the open chats while one of its agents is live", () => {
    const rows = (agent: Partial<EnvironmentThreadShell>) =>
      describeRows(
        build([
          thread("open", "app"),
          thread("done", "app", settled),
          child("agent", "done", agent),
        ]).items,
      );
    expect(rows({ session: sessionWith("running") })).toEqual([
      "folder App (2)",
      "lead open",
      "lead done",
      "agents 1",
    ]);
    // An agent waiting on the user also leads the folder and opens its lead by itself.
    expect(rows({ hasPendingApprovals: true })).toEqual([
      "folder App (2)",
      "lead done",
      "agents 1 open needs-you 1",
      "  child agent needs-you",
      "lead open",
    ]);
  });

  // ViewCode: the agents row opened itself for a waiting agent and a tap only flipped a stored
  // flag, so the row could not be closed and came out the wrong way once the need cleared.
  it("lets the user close a lead an agent's need opened, as web's override does", () => {
    const threads = [thread("lead", "app"), child("agent", "lead", { hasPendingApprovals: true })];
    const rows = (expansion: LeadExpansion) =>
      describeRows(
        buildHomeFolderList({
          threads,
          scopes,
          projectScoped: false,
          pendingTasks: [],
          environmentId: null,
          searchQuery: "",
          now: NOW,
          collapsedFolderKeys: new Set(),
          expandedLeadKeys: expansion.expanded,
          collapsedLeadKeys: expansion.collapsed,
          expandedSettledFolderKeys: new Set(),
          snoozedShelfExpanded: false,
        }).items,
      );
    const untouched: LeadExpansion = { expanded: new Set(), collapsed: new Set() };
    expect(rows(untouched)).toContain("agents 1 open needs-you 1");
    const closed = toggleLeadExpansion(untouched, `${ENV}:lead`, true);
    expect(rows(closed)).toContain("agents 1 needs-you 1");
    expect(rows(toggleLeadExpansion(closed, `${ENV}:lead`, false))).toContain(
      "agents 1 open needs-you 1",
    );
  });

  // ViewCode: a task one chat delegated to another computer listed there as an unrelated chat.
  it("lists a task delegated to another computer under the chat that started it", () => {
    const remote = EnvironmentId.make("env-remote");
    const delegated = (leadId: string) => ({
      ...thread("task", "app", { environmentId: remote }),
      source: {
        delegatedFrom: { environmentId: ENV, threadId: ThreadId.make(leadId), title: leadId },
      } as EnvironmentThreadShell["source"],
    });
    const threads = [thread("lead", "app"), delegated("lead")];
    expect(describeRows(build(threads, { expandedLeadKeys: ["lead"] }).items)).toEqual([
      "folder App (1)",
      "lead lead",
      "agents 1 open",
      expect.stringContaining("child task"),
    ]);
    expect(countHomeStatusFilters(threads).all).toBe(1);
    // Its own row while the chat that started it is not listed here.
    expect(countHomeStatusFilters([thread("other", "app"), delegated("gone")]).all).toBe(2);
  });

  // ViewCode: Move up/down stepped through the saved order of every folder, so across the
  // Needs you group, or past a chat of another folder, the row did not move.
  it("moves a lead past the lead shown next to it, and not across Needs you", () => {
    const order = (id: string, key: string, overrides: Partial<EnvironmentThreadShell> = {}) =>
      thread(id, "app", { activeOrderKey: key, ...overrides });
    const threads = [
      order("first", "a0"),
      thread("elsewhere", "docs", { activeOrderKey: "a1" }),
      order("blocked", "a2", { hasPendingUserInput: true }),
      order("last", "a3"),
    ];
    const everyMove = new Map(
      threads.map((row) => [`${ENV}:${row.id}`, { canMoveUp: true, canMoveDown: true }]),
    );
    const list = buildHomeFolderList({
      threads,
      scopes,
      projectScoped: false,
      pendingTasks: [],
      environmentId: null,
      searchQuery: "",
      now: NOW,
      collapsedFolderKeys: new Set(),
      expandedLeadKeys: new Set(),
      expandedSettledFolderKeys: new Set(),
      snoozedShelfExpanded: false,
      moveAvailability: everyMove,
    });
    const moves = Object.fromEntries(
      list.items.flatMap((item) =>
        item.type === "folder-lead"
          ? [
              [
                item.entry.item.thread.id,
                [
                  item.entry.canMoveUp,
                  item.entry.canMoveDown,
                  list.moveNeighbors.get(`${ENV}:${item.entry.item.thread.id}`),
                ],
              ],
            ]
          : [],
      ),
    );
    expect(moves).toMatchObject({
      blocked: [false, false, {}],
      first: [false, true, { down: `${ENV}:last` }],
      last: [true, false, { up: `${ENV}:first` }],
    });
  });

  it("puts chats that need the user first under Status, and nowhere else", () => {
    const threads = [
      thread("newer", "app", { createdAt: "2026-06-03T00:00:00.000Z" }),
      thread("blocked", "app", { hasPendingUserInput: true }),
    ];
    const leads = (folderSortOrders?: ReadonlyMap<string, "recent">) =>
      buildHomeFolderList({
        threads,
        scopes,
        projectScoped: false,
        pendingTasks: [],
        environmentId: null,
        searchQuery: "",
        now: NOW,
        collapsedFolderKeys: new Set(),
        expandedLeadKeys: new Set(),
        expandedSettledFolderKeys: new Set(),
        snoozedShelfExpanded: false,
        ...(folderSortOrders ? { folderSortOrders } : {}),
      }).items.flatMap((item) => (item.type === "folder-lead" ? [item.entry.item.thread.id] : []));
    expect(leads()).toEqual(["blocked", "newer"]);
    expect(leads(new Map([[scopes[0]!.key, "recent"]]))).toEqual(["newer", "blocked"]);
  });

  it("takes a snoozed lead off the shelf while one of its agents needs the user", () => {
    const snoozed = { snoozedUntil: "2026-07-01T00:00:00.000Z", snoozedAt: NOW };
    const rows = (agent: Partial<EnvironmentThreadShell>) =>
      describeRows(build([thread("lead", "app", snoozed), child("agent", "lead", agent)]).items);
    expect(rows({ session: sessionWith("running") })).toEqual(["snoozed 1"]);
    expect(rows({ hasPendingApprovals: true })[1]).toBe("lead lead");
  });

  it("folds a quiet settled tree's agents into its lead row", () => {
    const threads = [
      thread("done", "app", settled),
      child("idle", "done", { session: sessionWith("ready") }),
      child("gone", "idle"),
    ];
    expect(
      describeRows(build(threads, { expandedSettledFolderKeys: [scopes[0]!.key] }).items),
    ).toEqual(["folder App (0)", "settled 1 open", "lead done slim (2 agents)"]);
  });

  it("lists pinned leads above the folders", () => {
    const threads = [thread("pinned", "app", { pinnedAt: NOW }), thread("other", "app")];
    expect(describeRows(build(threads).items)).toEqual([
      "lead pinned",
      "folder App (1)",
      "lead other",
    ]);
  });

  it("lists a thread of an unknown project loose instead of dropping it", () => {
    const threads = [thread("stray", "gone"), thread("other", "app")];
    expect(describeRows(build(threads).items)).toEqual([
      "lead stray",
      "folder App (1)",
      "lead other",
    ]);
    expect(describeRows(build(threads, { onlyScope: scopes[1]! }).items)).toEqual([]);
  });

  it("searches active, settled and agent titles, opening what hides a match", () => {
    const threads = [
      thread("lead", "app", settled),
      child("fix-login", "lead"),
      thread("unrelated", "app"),
      thread("notes", "docs"),
    ];
    expect(
      describeRows(
        build(threads, {
          searchQuery: "LOGIN",
          collapsedFolderKeys: [scopes[0]!.key],
        }).items,
      ),
    ).toEqual([
      "folder App (0)",
      "settled 1 open",
      "lead lead slim",
      "agents 1 open muted",
      "  child fix-login stopped",
    ]);
  });
});

function sessionWith(status: "running" | "ready" | "stopped" | "error") {
  return {
    threadId: ThreadId.make("session"),
    status,
    providerName: "codex",
    runtimeMode: "full-access" as const,
    activeTurnId: null,
    lastError: null,
    updatedAt: NOW,
  };
}

describe("resolveHomeAgentStatus", () => {
  it("reads what the agent is doing", () => {
    const base = thread("t", "app");
    expect(resolveHomeAgentStatus({ ...base, session: sessionWith("running") })).toBe("working");
    expect(resolveHomeAgentStatus({ ...base, session: sessionWith("ready") })).toBe("idle");
    expect(resolveHomeAgentStatus({ ...base, session: sessionWith("stopped") })).toBe("stopped");
    expect(resolveHomeAgentStatus(base)).toBe("stopped");
    expect(resolveHomeAgentStatus({ ...base, session: sessionWith("error") })).toBe("failed");
    const turn = (state: "completed" | "interrupted" | "error") => ({
      turnId: TurnId.make("turn"),
      state,
      requestedAt: NOW,
      startedAt: NOW,
      completedAt: NOW,
      assistantMessageId: null,
    });
    // A finished turn is done, whatever its session does next; a stopped one stays stopped.
    expect(
      resolveHomeAgentStatus({
        ...base,
        session: sessionWith("ready"),
        latestTurn: turn("completed"),
      }),
    ).toBe("done");
    expect(resolveHomeAgentStatus({ ...base, latestTurn: turn("completed") })).toBe("done");
    expect(resolveHomeAgentStatus({ ...base, latestTurn: turn("interrupted") })).toBe("stopped");
    expect(
      resolveHomeAgentStatus({ ...base, session: sessionWith("ready"), latestTurn: turn("error") }),
    ).toBe("failed");
    expect(
      resolveHomeAgentStatus({
        ...base,
        session: sessionWith("running"),
        hasPendingApprovals: true,
      }),
    ).toBe("needs-you");
  });
});

describe("provider-native subagents", () => {
  // Their threads never get a run; the lead's shell says which it runs now.
  const lead = (running: string[]) =>
    thread("lead", "app", {
      session: sessionWith("running"),
      runningSubagentThreadIds: running.map((id) => ThreadId.make(id)),
    });

  it("reads an agent its lead runs as working, and as stopped once the lead lets it go", () => {
    const agent = child("native", "lead");
    const rows = (running: string[]) =>
      describeRows(build([lead(running), agent], { expandedLeadKeys: ["lead"] }).items);
    expect(rows(["native"])).toContain("  child native working");
    expect(rows([])).toContain("  child native stopped");
  });

  it("reads a native agent that did its work as done once the lead lets it go", () => {
    // Its thread holds the agent's work but never got a run or a session of its own.
    const agent = child("native", "lead", {
      source: { itemCount: 4 } as EnvironmentThreadShell["source"],
    });
    const rows = (running: string[]) =>
      describeRows(build([lead(running), agent], { expandedLeadKeys: ["lead"] }).items);
    expect(rows(["native"])).toContain("  child native working");
    expect(rows([])).toContain("  child native done");
    expect(resolveHomeAgentStatus(agent)).toBe("done");
  });

  it("counts a lead with a running native agent under Working", () => {
    const idleLead = thread("lead", "app", {
      session: sessionWith("ready"),
      runningSubagentThreadIds: [ThreadId.make("native")],
    });
    expect(countHomeStatusFilters([idleLead, child("native", "lead")]).working).toBe(1);
  });
});

describe("resolveHomeAgentModelLabel", () => {
  it("names the model the way its provider lists it, else compacts the id", () => {
    const configs = new Map([
      [
        ENV,
        {
          providers: [
            {
              instanceId: ProviderInstanceId.make("claudeAgent"),
              models: [{ slug: "claude-opus-5", name: "Claude Opus 5", shortName: "Opus 5" }],
            },
          ],
        },
      ],
    ]) as unknown as Parameters<typeof resolveHomeAgentModelLabel>[0];
    const listed = thread("t", "app", {
      modelSelection: {
        instanceId: ProviderInstanceId.make("claudeAgent"),
        model: "claude-opus-5",
      },
    });
    const unlisted = thread("u", "app", {
      modelSelection: {
        instanceId: ProviderInstanceId.make("claudeAgent"),
        model: "claude-sonnet-4-20250514",
      },
    });
    expect(resolveHomeAgentModelLabel(configs, listed)).toBe("Opus 5");
    expect(resolveHomeAgentModelLabel(configs, unlisted)).toBe("sonnet-4");
  });
});

describe("agent control on the folder list", () => {
  const threads = [
    thread("lead", "app", { session: sessionWith("running") }),
    child("worker", "lead", { session: sessionWith("running") }),
    child("paused", "lead"),
  ];
  const list = buildHomeFolderList({
    threads,
    scopes,
    projectScoped: false,
    pendingTasks: [],
    environmentId: null,
    searchQuery: "",
    now: NOW,
    collapsedFolderKeys: new Set(),
    expandedLeadKeys: new Set([`${ENV}:lead`]),
    expandedSettledFolderKeys: new Set(),
    snoozedShelfExpanded: false,
    agentControl: new Map([[`${ENV}:paused`, { paused: true, queued: 2 }]]),
  });

  it("marks a stopped agent paused and counts it on the agents row", () => {
    expect(describeRows(list.items)).toEqual([
      "folder App (1)",
      "lead lead",
      "agents 2 open",
      "[working]",
      "  child worker working",
      "[needs-you]",
      "  child paused paused",
    ]);
    const agentsRow = list.items.find((item) => item.type === "folder-agents");
    expect(agentsRow?.type === "folder-agents" && agentsRow.pausedCount).toBe(1);
    const pausedRow = list.items.find(
      (item) => item.type === "folder-child" && item.thread.id === "paused",
    );
    expect(pausedRow?.type === "folder-child" && pausedRow.queued).toBe(2);
  });

  it("gives the lead its tree's counts for Stop all", () => {
    const lead = list.items.find((item) => item.type === "folder-lead");
    expect(lead?.type === "folder-lead" && lead.agentTree).toEqual({
      running: 2,
      paused: 1,
      queued: 2,
    });
  });
});

describe("home status filter", () => {
  const running = { session: { status: "running" } } as Partial<EnvironmentThreadShell>;
  const threads = [
    thread("busy", "app", running),
    thread("blocked", "app", { hasPendingApprovals: true }),
    thread("broken", "docs", { session: { status: "error" } } as Partial<EnvironmentThreadShell>),
    thread("quiet", "docs"),
    thread("lead", "app"),
    child("worker", "lead", running),
  ];
  const leads = (filter: "all" | "working" | "needs-you") =>
    build(threads, { statusFilter: filter }).items.flatMap((item) =>
      item.type === "folder-lead" ? [item.entry.item.thread.id] : [],
    );

  it("keeps every thread for all", () => {
    expect(leads("all").sort()).toEqual(["blocked", "broken", "busy", "lead", "quiet"]);
  });

  it("keeps working threads and a lead whose child agent is working", () => {
    expect(leads("working").sort()).toEqual(["busy", "lead"]);
    expect(describeRows(build(threads, { statusFilter: "working" }).items)).toContain(
      "  child worker working",
    );
  });

  it("counts lead trees per chip", () => {
    expect(countHomeStatusFilters(threads)).toEqual({ all: 5, working: 2, "needs-you": 1 });
  });

  // The chip said "Working 1" and opened "Nothing working": it counted a side chat, RockBot
  // and other projects, none of which the list shows.
  it("counts only what the list shows", () => {
    const all = [
      ...threads,
      thread("side", "app", { ...running, kind: "sidechat" }),
      // Desktop's `/side` marks the native shell only; it nested under its parent as an agent.
      child("slash-side", "blocked", {
        ...running,
        source: { lineage: { sideChat: true } } as never,
      }),
      thread("old", "app", { ...running, archivedAt: NOW }),
    ];
    expect(all.filter(isHomeListedThread).map((entry) => entry.id)).toEqual(
      threads.map((entry) => entry.id),
    );
    const scope = (projectId: string | null) => ({
      environmentId: null,
      projectKeys: projectId === null ? null : new Set([`${ENV}:${projectId}`]),
    });
    expect(countHomeStatusFilters(all, scope(null))).toEqual({
      all: 5,
      working: 2,
      "needs-you": 1,
    });
    expect(countHomeStatusFilters(all, scope("docs"))).toEqual({
      all: 2,
      working: 0,
      "needs-you": 0,
    });
  });

  it("opens a collapsed folder that holds a chip's match", () => {
    const rows = describeRows(
      build(threads, { statusFilter: "needs-you", collapsedFolderKeys: [scopes[0]!.key] }).items,
    );
    expect(rows).toEqual(["folder App (1)", "lead blocked"]);
  });

  it("keeps approvals and questions for needs you, not failures", () => {
    expect(leads("needs-you")).toEqual(["blocked"]);
  });
});

describe("folder cards", () => {
  it("marks the first and last row of each folder so rows draw one card", () => {
    const { items } = build([thread("a1", "app"), thread("a2", "app"), thread("d1", "docs")]);
    const edges = items.map((item) =>
      "folderEdge" in item && item.folderEdge
        ? `${item.type}${item.folderEdge.first ? " first" : ""}${item.folderEdge.last ? " last" : ""}`
        : `${item.type} -`,
    );
    expect(edges).toEqual([
      "folder-header first",
      "folder-lead",
      "folder-lead last",
      "folder-header first",
      "folder-lead last",
    ]);
  });

  it("keeps a folder's draft inside its card and closes the card on it", () => {
    const draft = {
      kind: "draft",
      key: "draft:a",
      environmentId: ENV,
      projectId: ProjectId.make("app"),
      projectTitle: undefined,
      projectCwd: undefined,
      title: "Unsent idea",
      createdAt: NOW,
      draftKey: "a",
      draft: {} as PendingDraftTask["draft"],
    } satisfies PendingDraftTask;
    const { items } = build([thread("a1", "app")], { pendingTasks: [draft] });
    const last = items.at(-1);
    expect(last?.type).toBe("v2-pending");
    expect(last && "folderEdge" in last ? last.folderEdge : undefined).toEqual({
      first: false,
      last: true,
    });
  });

  it("closes a folder card on its settled row", () => {
    const { items } = build([thread("a1", "app"), thread("a2", "app", settled)]);
    const last = items.at(-1);
    expect(last?.type).toBe("folder-settled");
    expect(last && "folderEdge" in last ? last.folderEdge?.last : undefined).toBe(true);
  });
});

describe("agent groups and folder sort", () => {
  const minute = (value: number) => `2026-06-02T10:${String(value).padStart(2, "0")}:00.000Z`;
  const turn = (state: "running" | "completed", start: number) => ({
    turnId: TurnId.make(`turn-${start}`),
    state,
    requestedAt: minute(start),
    startedAt: minute(start),
    completedAt: state === "completed" ? minute(start + 1) : null,
    assistantMessageId: null,
  });
  const threads = [
    thread("lead", "app"),
    child("zeta", "lead", { session: sessionWith("running"), latestTurn: turn("running", 5) }),
    child("asks", "lead", { hasPendingUserInput: true, latestTurn: turn("running", 4) }),
    child("old", "lead", { session: sessionWith("ready"), latestTurn: turn("completed", 1) }),
    child("new", "lead", { session: sessionWith("ready"), latestTurn: turn("completed", 8) }),
  ];
  const appKey = scopes[0]!.key;
  const listWith = (options: {
    readonly expandedDone?: boolean;
    readonly sortOrders?: ReadonlyMap<string, "status" | "recent" | "name">;
  }) =>
    buildHomeFolderList({
      threads,
      scopes,
      projectScoped: false,
      pendingTasks: [],
      environmentId: null,
      searchQuery: "",
      now: NOW,
      collapsedFolderKeys: new Set(),
      expandedLeadKeys: new Set([`${ENV}:lead`]),
      expandedDoneLeadKeys: new Set(options.expandedDone ? [`${ENV}:lead`] : []),
      ...(options.sortOrders ? { folderSortOrders: options.sortOrders } : {}),
      expandedSettledFolderKeys: new Set(),
      snoozedShelfExpanded: false,
    });

  it("groups a lead's agents by status with Done folded until opened", () => {
    expect(describeRows(listWith({}).items).slice(2)).toEqual([
      "agents 4 open needs-you 1",
      "[working]",
      "  child zeta working",
      "[needs-you]",
      "  child asks needs-you",
      "[done 2]",
    ]);
    expect(describeRows(listWith({ expandedDone: true }).items).slice(-3)).toEqual([
      "[done 2 open]",
      "  child new done",
      "  child old done",
    ]);
  });

  it("lists agents flat by name when the folder sorts by name", () => {
    const list = listWith({ sortOrders: new Map([[appKey, "name"]]) });
    expect(describeRows(list.items).slice(3)).toEqual([
      "  child asks needs-you",
      "  child new done",
      "  child old done",
      "  child zeta working",
    ]);
    const header = list.items.find((item) => item.type === "folder-header");
    expect(header?.type === "folder-header" && header.sortOrder).toBe("name");
  });
});
