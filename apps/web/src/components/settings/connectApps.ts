import type {
  McpServerDraft,
  McpServerDraftProblem,
} from "@t3tools/client-runtime/mcp-server-form";
import type { McpServerConfig } from "@t3tools/contracts/agentTools";

/**
 * Hosted apps one tap connects: an address, then the app's own sign-in, and nothing to type.
 * Add one only with its official endpoint confirmed, and only if it needs no key or header.
 */
export const POPULAR_APPS = [
  { id: "sentry", name: "Sentry", url: "https://mcp.sentry.dev/mcp" },
] as const;

export type PopularApp = (typeof POPULAR_APPS)[number];

/** Whether the environment already has a server at this app's address. */
export const isPopularAppConnected = (
  app: PopularApp,
  configs: Readonly<Record<string, McpServerConfig>>,
): boolean =>
  Object.values(configs).some(
    ({ transport }) => transport.type === "http" && transport.url === app.url,
  );

/** A draft that already uses what More holds, so the fold opens with it. */
export const draftUsesMore = (draft: McpServerDraft): boolean =>
  draft.variables.length > 0 || draft.oauth.manual || draft.eager;

/** A problem in a field More holds, which has to open to show it. */
export const isProblemUnderMore = (problem: McpServerDraftProblem | undefined): boolean =>
  problem !== undefined &&
  problem.field !== "name" &&
  problem.field !== "url" &&
  problem.field !== "command";

/** What saving a new server does next: an address without headers goes on to its sign-in. */
export const connectAction = (draft: McpServerDraft): "sign-in" | "connect" =>
  draft.kind === "http" && draft.variables.length === 0 ? "sign-in" : "connect";
