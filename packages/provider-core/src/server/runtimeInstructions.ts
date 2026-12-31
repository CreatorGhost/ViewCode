// oxlint-disable effecttsgo/node-builtin-import -- a constant path computed at load, no Effect runtime.
import type { AgentFeedbackMode } from "@t3tools/contracts/settings";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { ProviderAdapterRuntimePolicy } from "./ProviderAdapter.ts";

/** Omit feedback instructions when the tool is disabled. */
export const AGENT_FEEDBACK_INSTRUCTIONS = {
  off: "",
  "on-request": "Use `t3_feedback` only when the user asks you to send T3 feedback.",
  auto: "`t3_feedback` reports are wanted and cheap. Send one, then continue, when a T3 tool or `t3` command fails or gives a wrong result, the user corrects how you use T3 Code, or a T3 capability you looked for is missing. Once per problem; also when the user asks. Only about T3 Code, never the user's code or other tools.",
} satisfies Record<AgentFeedbackMode, string>;

/** Session-invariant; harnesses with a native system-prompt append can carry it once per session. */
export const PULL_REQUEST_LINKING_INSTRUCTIONS = `<pull_request_linking>
If asked for no PR links, never link, unlink_pull_request each PR you open (even via CLI), watch only if asked. Otherwise link each PR you create, take over or push to: link_pull_request, full URL, every stack layer. Report failures. Skip PRs only read, reviewed or mentioned. To keep this thread open, pass settleThread:false on pull_request_merge or t3_thread_organize unsettle before a CLI merge. Call watch_pull_request when asked to monitor or babysit, or when your work, such as a merge, waits on checks or reviews, even after an earlier unwatch. Update and push the branch first, then watch and end your turn. Otherwise act now or hand back. Delegated children never watch, even if told to. After PR work, a child's last line is: PR <full URL>, head <SHA>, checks and reviews <state>. For PR waits, no sleep, loops, gh --watch, Monitor or ScheduleWakeup. Before handback, unwatch_pull_request any you watch. Use listed pull_request_* tools, ci_logs and ci_rerun, not forge CLIs, unless asked. pull_request_create links for you.
If available, link_issue each issue you take on or file, even via CLI; skip ones you only read.
</pull_request_linking>`;

/**
 * ViewCode: the stack-diagram skill (caru-ini/stack-diagram, MIT), written here by the server
 * before a turn. Outside the T3 home on purpose: it is a tool, not user data, and the agent's
 * shell runs on the server's machine.
 */
export const STACK_DIAGRAM_SKILL_DIR = NodePath.join(
  NodeOS.homedir(),
  ".viewcode-tools",
  "skills",
  "stack-diagram",
);

/**
 * Mermaid renders in the client and needs no MCP, so every session gets this. Codex sends it as
 * its own `additionalContext` entry to keep each entry under Codex's per-entry cap.
 */
export const VIEWCODE_DIAGRAMS_GUIDANCE = `A \`\`\`mermaid block in your reply renders inline as a diagram the reader can expand, zoom and pan. Use one unasked when a flowchart, sequence, state, class, ER, gantt, pie, git graph, mindmap or timeline diagram explains better than prose. The reader already sees it, so don't point to mermaid.live or another viewer, say where to view it, or restate it in prose, and don't build HTML pages, servers or screenshots to show a Mermaid diagram. Don't set colours (style, classDef, init themes); ViewCode themes diagrams. For an architecture, system or tech-stack diagram of real products (clouds, frameworks, databases, services), read ${NodePath.join(STACK_DIAGRAM_SKILL_DIR, "SKILL.md")} and follow it instead: it draws one with the products' official logos, and you embed its picture in your reply. Use Mermaid for those only when the user asks for Mermaid or the skill can't run (no Python 3 or no network).`;

/**
 * The client gives a quoted draft a copy button that converts it for Slack, WhatsApp, email and
 * so on, so drafts need to arrive as a bare quote. Like the diagrams guidance it needs no MCP.
 */
export const VIEWCODE_DRAFTS_GUIDANCE = `When you draft a message for the user to send elsewhere (Slack, email, WhatsApp, a PR comment…), put only the message itself in a \`>\` quote block in plain Markdown, with no commentary inside it; ViewCode gives the quote a copy button that converts it for the destination.`;

/**
 * The collaborative browser also goes through a CLI, so a session without ViewCode's MCP server
 * (managed MCP, the tools turned off, or a provider with no MCP) can still use it. Only for a
 * session whose environment has the CLI (`browserCliAvailable`).
 */
export const BROWSER_CLI_GUIDANCE = `ViewCode's collaborative browser, which the user sees in their ViewCode window, is also available from your shell as the viewcode-browser command. Run \`viewcode-browser help\` before first use; its output is the manual. When the t3-code MCP server's preview_* tools are in your tool list, prefer them: they drive the same browser and tab. Either way, open, inspect and test web pages and local dev servers in this browser, which the user can watch. Do not launch Playwright (with any engine, including its Firefox), Puppeteer, agent-browser, a headless Chrome or another browser window unless viewcode-browser reports that no browser is available, the user asks for a different browser, or you are running the project's own end-to-end tests.`;

/**
 * Omit model and effort when the harness can change them without resending this text. `separateEntries` leaves out
 * the diagrams, drafts and browser blocks, for a caller that sends each as its own entry (Codex).
 */
export function buildRuntimeInstructions(
  runtime: {
    readonly harness: string;
    readonly agentFeedback?: AgentFeedbackMode;
    readonly model?: string | undefined;
    readonly modelName?: string | undefined;
    readonly reasoningEffort?: string | undefined;
    /** False when the session's system prompt already carries the linking instructions. */
    readonly pullRequestLinking?: boolean;
    /** Adds the folder list of a multi-folder thread. */
    readonly runtimePolicy?: Pick<ProviderAdapterRuntimePolicy, "cwd" | "workspace"> | undefined;
    /** The session's environment has the `viewcode-browser` CLI. */
    readonly browserCli?: boolean | undefined;
  },
  options: { readonly separateEntries?: boolean } = {},
): string {
  const harness = toSingleLine(runtime.harness);
  const model = toSingleLine(runtime.model ?? "");
  const modelName = toSingleLine(runtime.modelName ?? "");
  const effort = toSingleLine(runtime.reasoningEffort ?? "");
  const modelLabel =
    modelName && modelName !== model ? `${modelName} (model slug: ${model})` : model;
  const modelInfo = model && !isUnnamedSetting(model) ? `, as ${modelLabel}` : "";
  const effortInfo = effort && !isUnnamedSetting(effort) ? ` with ${effort} reasoning effort` : "";
  const runtimeInfo = `<runtime_info>In case you're asked: you are running in ViewCode through the ${harness} harness${modelInfo}${effortInfo}. No need to mention this otherwise. You can embed images, video, and audio using Markdown image syntax with absolute file paths. Link every other file you cite or produce by its absolute path, as in [http.ts:42](/abs/path/http.ts:42), so the user can open it in ViewCode's files viewer.</runtime_info>`;
  const guidance =
    options.separateEntries === true
      ? []
      : [
          `<viewcode_diagrams>\n${VIEWCODE_DIAGRAMS_GUIDANCE}\n</viewcode_diagrams>`,
          `<viewcode_drafts>\n${VIEWCODE_DRAFTS_GUIDANCE}\n</viewcode_drafts>`,
          ...(runtime.browserCli === true
            ? [`<viewcode_browser>\n${BROWSER_CLI_GUIDANCE}\n</viewcode_browser>`]
            : []),
        ];
  const info = [runtimeInfo, ...guidance].join("\n\n");
  const feedbackLine = AGENT_FEEDBACK_INSTRUCTIONS[runtime.agentFeedback ?? "off"];
  const feedback = feedbackLine ? `\n${feedbackLine}` : "";
  const workspace =
    runtime.runtimePolicy === undefined ? "" : buildWorkspaceInstructions(runtime.runtimePolicy);
  const linked =
    runtime.pullRequestLinking === false ? info : `${info}\n\n${PULL_REQUEST_LINKING_INSTRUCTIONS}`;
  return [linked + feedback, ...(workspace === "" ? [] : [workspace])].join("\n\n");
}

const isUnnamedSetting = (value: string) => /^(auto|default)$/i.test(value);

function toSingleLine(value: string): string {
  return value.replaceAll(/\s+/g, " ").trim();
}

// Codex truncates context entries over 4,000 bytes, and this block is sent as its own entry.
const WORKSPACE_INSTRUCTIONS_MAX_BYTES = 3_600;
const FOLDER_NAME_MAX_LENGTH = 64;
// Control characters and Unicode line separators would let a name or path add lines.
const LINE_BREAKING = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const textEncoder = new TextEncoder();

const byteLength = (value: string) => textEncoder.encode(value).length;

/** Names come from users and disk; keep each one a short label that cannot close the block. */
function folderLabel(name: string): string {
  const label = Array.from(
    name.replaceAll(LINE_BREAKING, " ").replaceAll(/[<>`]/g, " ").replaceAll(/\s+/g, " ").trim(),
  );
  if (label.length === 0) return "folder";
  return label.length > FOLDER_NAME_MAX_LENGTH
    ? `${label.slice(0, FOLDER_NAME_MAX_LENGTH - 1).join("")}…`
    : label.join("");
}

const folderPath = (value: string) =>
  value.replaceAll(LINE_BREAKING, "?").replaceAll("<", "‹").replaceAll(">", "›");

/** Lists a multi-folder thread's folders. Empty for single-folder threads, so their text is unchanged. */
export function buildWorkspaceInstructions(
  runtimePolicy: Pick<ProviderAdapterRuntimePolicy, "cwd" | "workspace">,
): string {
  const workspace = runtimePolicy.workspace;
  if (workspace === undefined || workspace.folders.length === 0) return "";
  const head = [
    "<workspace_folders>",
    "This project spans several folders. Each Git repository has its own history and branches: run Git commands inside the repository you change, and commit each one separately.",
    ...(runtimePolicy.cwd === null
      ? []
      : [`- Your working directory: ${folderPath(runtimePolicy.cwd)}`]),
  ];
  const tail = ["</workspace_folders>"];
  const entries = workspace.folders.map(
    (folder) =>
      `- ${folderLabel(folder.name)} (${folder.isGitRepository ? "Git repository" : "folder"}): ${folderPath(folder.path)}`,
  );
  // Reserve room for the line that counts folders left out.
  let budget = WORKSPACE_INSTRUCTIONS_MAX_BYTES - byteLength([...head, ...tail].join("\n")) - 32;
  const shown: Array<string> = [];
  for (const entry of entries) {
    budget -= byteLength(entry) + 1;
    if (budget < 0) break;
    shown.push(entry);
  }
  const hidden = entries.length - shown.length;
  return [...head, ...shown, ...(hidden > 0 ? [`- Not listed: ${hidden} more`] : []), ...tail].join(
    "\n",
  );
}
