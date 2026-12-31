import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { OrchestrationProjectShell } from "@t3tools/contracts/orchestrationProject";
import type {
  OrchestrationV2TurnItemStatus,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import type { ServerProvider } from "@t3tools/contracts/server";
import { formatModelSlugName, resolveSelectableModel } from "@t3tools/shared/model";
import { fileDisplayName } from "@t3tools/shared/path";
import { graphemeCutIndex, trimCutPrefix } from "@t3tools/shared/String";
import { resolveModelShortName } from "../providerClients.ts";
import { isTerminalSubagentStatus } from "./subagentRuntime.ts";
import { mSource, msg, plural, part } from "gt-i18n";
import type { M } from "gt-i18n";

export function subagentGroupSummary(
  members: ReadonlyArray<{ readonly status: OrchestrationV2TurnItemStatus }>,
  resolve: M = mSource,
) {
  const active = members.some(
    ({ status }) => status === "pending" || status === "running" || status === "waiting",
  );
  return {
    label: active
      ? resolve(
          msg`${plural(
            { count: members.length },
            {
              one: part`Kicked off ${{ count: members.length }} subagent`,
              other: part`Kicked off ${{ count: members.length }} subagents`,
            },
          )}`,
        )
      : resolve(
          msg`${plural(
            { count: members.length },
            {
              one: part`Ran ${{ count: members.length }} subagent`,
              other: part`Ran ${{ count: members.length }} subagents`,
            },
          )}`,
        ),
    active,
    failed: members.some(({ status }) => status === "failed"),
  };
}

const SUBAGENT_STATUS_COUNTS = {
  working: ({ count }: { count: number }) => msg`${{ count }} working`,
  done: ({ count }: { count: number }) => msg`${{ count }} done`,
  failed: ({ count }: { count: number }) => msg`${{ count }} failed`,
  stopped: ({ count }: { count: number }) => msg`${{ count }} stopped`,
  idle: ({ count }: { count: number }) => msg`${{ count }} idle`,
};

export function summarizeSubagentStatuses(
  statuses: ReadonlyArray<OrchestrationV2TurnItemStatus>,
  resolve: M = mSource,
): string {
  const counts = { working: 0, done: 0, failed: 0, stopped: 0, idle: 0 };
  for (const status of statuses) {
    if (status === "pending" || status === "running" || status === "waiting") counts.working += 1;
    else if (status === "completed") counts.done += 1;
    else if (status === "failed") counts.failed += 1;
    else if (status === "idle") counts.idle += 1;
    else counts.stopped += 1;
  }
  return (Object.keys(counts) as Array<keyof typeof counts>)
    .filter((key) => counts[key] > 0)
    .map((key) => resolve(SUBAGENT_STATUS_COUNTS[key]({ count: counts[key] })))
    .join(" · ");
}

export function formatSubagentDisplayTitle(title: string): string {
  const displayTitle = title.replace(/^Subagent:\s*/i, "");
  const path = /^\/root\/(?:[^/]+\/)*([^/]+)\/?$/u.exec(displayTitle);
  if (path === null) return displayTitle;

  const name = path[1]!.replace(/[_\s]+/gu, " ").trim();
  return name.replace(/(^|\s)\S/gu, (letter) => letter.toUpperCase()) || displayTitle;
}

export function resolveSubagentMetadata(
  input: {
    readonly model: string | null;
    readonly modelSelection?: Pick<ModelSelection, "model"> | undefined;
    readonly provider?: Pick<ServerProvider, "driver" | "models"> | null | undefined;
    readonly parentThread?:
      | Pick<OrchestrationV2ThreadShell, "projectId" | "worktreePath">
      | null
      | undefined;
    readonly childThread?:
      | Pick<OrchestrationV2ThreadShell, "branch" | "worktreePath">
      | null
      | undefined;
    readonly parentProject?: Pick<OrchestrationProjectShell, "workspaceRoot"> | null | undefined;
    readonly childProject?:
      | Pick<OrchestrationProjectShell, "id" | "title" | "workspaceRoot">
      | null
      | undefined;
  },
  resolve: M = mSource,
) {
  const model = input.model?.trim() || input.modelSelection?.model.trim();
  // A reported ID outside the catalog (e.g. one encoding the effort) can still have a catalog selection.
  const slug = input.provider
    ? (resolveSelectableModel(input.provider.driver, model, input.provider.models) ??
      resolveSelectableModel(
        input.provider.driver,
        input.modelSelection?.model,
        input.provider.models,
      ))
    : model;
  const catalogModel = input.provider?.models.find((candidate) => candidate.slug === slug);
  const reportedLabel = catalogModel
    ? (resolveModelShortName(catalogModel, input.provider?.driver) ?? catalogModel.name)
    : model
      ? formatModelSlugName(model)
      : resolve(msg("Not reported"));
  const qualifier = catalogModel?.subProvider?.trim();
  const modelLabel = qualifier
    ? reportedLabel
        .replace(
          new RegExp(
            `^${qualifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s*[.:/-]\\s*|\\s+)`,
            "iu",
          ),
          "",
        )
        .trim() || reportedLabel
    : reportedLabel;
  const parentWorkspace = input.parentThread?.worktreePath ?? input.parentProject?.workspaceRoot;
  const childWorkspace = input.childThread?.worktreePath ?? input.childProject?.workspaceRoot;
  const workspace = [
    ...(input.parentThread &&
    input.childProject &&
    input.childProject.id !== input.parentThread.projectId
      ? [
          {
            label: resolve(msg({ context: "field label" })`Project`),
            value: input.childProject.title,
          },
        ]
      : []),
    ...(parentWorkspace && childWorkspace && parentWorkspace !== childWorkspace
      ? [
          {
            label: input.childThread?.branch
              ? resolve(msg({ context: "field label" })`Branch`)
              : input.childThread?.worktreePath
                ? resolve(msg({ context: "field label" })`Worktree`)
                : resolve(msg({ context: "field label" })`Workspace`),
            value: input.childThread?.branch ?? fileDisplayName(childWorkspace),
          },
        ]
      : []),
  ];
  return { modelLabel, modelSlug: slug ?? model ?? null, workspace };
}

// Reports often open with a markdown heading and bold labels; a one-line preview
// shows their text, not the syntax.
const SUBAGENT_PREVIEW_SOURCE_LIMIT = 4_000;

export function subagentDetailPreview(input: {
  readonly status: OrchestrationV2TurnItemStatus;
  readonly result?: string | null | undefined;
  readonly progress?: string | null | undefined;
}): string | null {
  const terminal = isTerminalSubagentStatus(input.status);
  const preferred = terminal ? input.result : input.progress;
  const fallback = terminal ? input.progress : input.result;
  const detail = preferred?.trim() || fallback?.trim() || "";
  // Reports can be huge; markdown only shortens, so a bounded prefix covers the preview.
  const bounded = detail.length > SUBAGENT_PREVIEW_SOURCE_LIMIT;
  const compact = markdownText(bounded ? detail.slice(0, SUBAGENT_PREVIEW_SOURCE_LIMIT) : detail)
    .replace(/\s+/gu, " ")
    .trim();
  if (!bounded && compact.length <= 280) return compact || null;
  const characters: string[] = [];
  let units = 0;
  for (const character of compact) {
    if (units + character.length > 280) {
      const end = characters.length;
      characters.push(character);
      const cut = graphemeCutIndex(characters, end);
      return `${trimCutPrefix(characters.slice(0, cut).join(""), characters[cut] ?? "")}…`;
    }
    characters.push(character);
    units += character.length;
  }
  return `${trimCutPrefix(characters.join(""), "")}…`;
}

const CHILD_TASK_ENDED = /^Child task ended with status\b/i;

/**
 * Markdown as the text it stands for, lines kept. Headings and bullets are read per line, so this
 * runs before anything joins the lines: after that a `#` in a sentence looks like a heading.
 */
function markdownText(markdown: string): string {
  if (!/[[#*`_-]/.test(markdown)) return markdown;
  return (
    markdown
      // Brackets that are no link are matched and kept whole: retrying from each `[` is quadratic.
      .replace(
        /!?\[([^\]]+)(?:$|\](\((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*\))?)/g,
        (match, label: string, destination?: string) => (destination === undefined ? match : label),
      )
      .replace(/^[ \t]*[-*][ \t]+/gm, "")
      .replace(/^[ \t]{0,3}#{1,6}[ \t]+(?=\S)/gm, "")
      // Odd parts are code spans, where `*` and `_` are literal.
      .split(/(`[^`\n]+`)/)
      .map((part, index) =>
        index % 2 === 1
          ? part.slice(1, -1)
          : part
              .replace(/`/g, "")
              // Delimiters must hug words, which leaves globs, products and snake_case alone.
              .replace(/(?<![\w*\\/])(\*{2,3})(?=[^\s*/])([^\n]+?)(?<=[^\s*/])\1(?![\w*/])/g, "$2")
              .replace(
                /(?<![\w*\\/])([*_])(?=[\p{L}\p{N}"'(])([^*_\n]+?)(?<=[^\s*_/])\1(?![\w*/])/gu,
                "$2",
              ),
      )
      .join("")
  );
}

export function subagentCardDetail(detail: string | null | undefined): string | null {
  if (!detail || CHILD_TASK_ENDED.test(detail)) return null;
  return markdownText(detail).replace(/\s+/g, " ").trim() || null;
}

/** The one-line preview of a subagent's progress or result, as plain text. */
export function subagentCardPreview(input: {
  readonly status: OrchestrationV2TurnItemStatus;
  readonly result?: string | null | undefined;
  readonly progress?: string | null | undefined;
}): string | null {
  // subagentDetailPreview already reads the Markdown as text.
  const preview = subagentDetailPreview(input);
  return preview === null || CHILD_TASK_ENDED.test(preview) ? null : preview;
}

/** One spawned agent's state as its row in the thinking log shows it. */
export type SubagentRowState =
  | "working"
  | "waiting"
  | "queued"
  | "paused"
  | "done"
  | "failed"
  | "stopped"
  | "idle";

/** A paused agent (agent control's Stop) reads as paused whatever its last turn did. */
export function subagentRowState(
  status: OrchestrationV2TurnItemStatus,
  control?: { readonly paused: boolean } | undefined,
): SubagentRowState {
  if (control?.paused) return "paused";
  switch (status) {
    case "pending":
      return "queued";
    case "running":
      return "working";
    case "waiting":
      return "waiting";
    case "completed":
      return "done";
    case "failed":
      return "failed";
    case "idle":
      return "idle";
    case "cancelled":
    case "interrupted":
      return "stopped";
  }
}

export function subagentRowStateLabel(
  state: SubagentRowState,
  control?: { readonly queued: number } | undefined,
): string {
  if (state === "paused") {
    const queued = control?.queued ?? 0;
    return queued > 0 ? `paused · ${queued} queued` : "paused";
  }
  return state;
}

/** The states that still move: the row reads in the live colour, not the finished one. */
export function subagentRowIsActive(state: SubagentRowState): boolean {
  return state === "working" || state === "waiting" || state === "queued" || state === "paused";
}

const ROW_STATE_ORDER: ReadonlyArray<SubagentRowState> = [
  "working",
  "waiting",
  "queued",
  "paused",
  "done",
  "failed",
  "stopped",
  "idle",
];

/** "4 working · 1 done · 1 failed": how many of a spawn's agents are in each state. */
export function summarizeSubagentRowStates(states: ReadonlyArray<SubagentRowState>): string {
  const counts = new Map<SubagentRowState, number>();
  for (const state of states) counts.set(state, (counts.get(state) ?? 0) + 1);
  return ROW_STATE_ORDER.flatMap((state) => {
    const count = counts.get(state);
    return count ? [`${count} ${state}`] : [];
  }).join(" · ");
}

export function spawnedAgentsHeading(count: number): string {
  return `Spawned ${count} ${count === 1 ? "agent" : "agents"}`;
}

/** Rows a spawn lists before the rest fold into "+N more"; at this size or less, all show. */
const MAX_VISIBLE_AGENT_ROWS = 8;

export function visibleAgentRows<Agent>(
  agents: ReadonlyArray<Agent>,
  limit = MAX_VISIBLE_AGENT_ROWS,
): { readonly visible: ReadonlyArray<Agent>; readonly hidden: number } {
  if (agents.length <= limit) return { visible: agents, hidden: 0 };
  const visible = agents.slice(0, limit - 1);
  return { visible, hidden: agents.length - visible.length };
}

/** The spawn's rail marker: live while any agent works, a dead end if one failed, else merged. */
export function spawnedAgentsMarker(
  states: ReadonlyArray<SubagentRowState>,
): "live" | "dead-end" | "merged" {
  if (states.some((state) => state === "working")) return "live";
  if (states.some((state) => state === "failed")) return "dead-end";
  return "merged";
}
