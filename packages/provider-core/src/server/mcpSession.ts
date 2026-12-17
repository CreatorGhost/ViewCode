import type {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ResolvedMcpServer,
  ThreadId,
} from "@t3tools/contracts";
import type * as Effect from "effect/Effect";

/**
 * Sent by MCP clients that cannot defer tools themselves. `"deferred"` lists a core set plus
 * `tool_search` (for clients that reload on `notifications/tools/list_changed`); `"deferred-proxy"`
 * keeps a fixed core set plus `tool_search` (with schemas) and `tool_call` (for clients that
 * freeze their toolbox per turn).
 */
export const MCP_TOOL_EXPOSURE_HEADER = "t3-tool-exposure";
/** Sent on Codex's direct-only MCP registration so `tools/list` returns only its direct pair. */
export const MCP_DIRECT_TOOLS_HEADER = "t3-direct-tools";
export const CODEX_DIRECT_ONLY_T3_TOOLS = ["t3_thread_wait", "delegate_task"] as const;
export const CODEX_DIRECT_ONLY_T3_TOOL_SET: ReadonlySet<string> = new Set(
  CODEX_DIRECT_ONLY_T3_TOOLS,
);

export type McpToolExposureMode = "deferred" | "deferred-proxy";

export function parseMcpToolExposureMode(
  value: string | undefined,
): McpToolExposureMode | undefined {
  const trimmed = value?.trim();
  return trimmed === "deferred" || trimmed === "deferred-proxy" ? trimmed : undefined;
}

/**
 * The user's tools for one thread, resolved from settings and the thread's overrides when the
 * session is prepared. Adapters add the servers next to `t3-code` and hide
 * the skills where their provider can.
 */
export interface McpProviderSessionTools {
  /** Enabled servers with secrets materialized, sorted by name. */
  readonly servers: ReadonlyArray<ResolvedMcpServer>;
  /** Skill names hidden from the agent, sorted. */
  readonly disabledSkills: ReadonlyArray<string>;
  /** Servers of the agent's own config the session skips, sorted; absent means none. */
  readonly disabledAgentMcpServers?: ReadonlyArray<string>;
  /**
   * Changes whenever `servers` or `disabledSkills` do, without exposing a
   * secret. Adapters compare it to decide when a live process is stale.
   */
  readonly fingerprint: string;
}

export const EMPTY_MCP_PROVIDER_SESSION_TOOLS: McpProviderSessionTools = {
  servers: [],
  disabledSkills: [],
  fingerprint: "",
};

export interface McpStdioLaunch {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string>>;
}

export interface McpProviderSessionConfig {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly subagent?: boolean;
  readonly providerSessionId: string;
  readonly providerInstanceId: ProviderInstanceId;
  readonly endpoint: string;
  readonly stdio?: McpStdioLaunch;
  readonly browserEndpoint?: string;
  readonly browserCliShimDir?: string;
  readonly cliPathSeparator?: string;
  readonly reviewEndpoint?: string;
  readonly computerUseEndpoint?: string;
  readonly reviewCliShimDir?: string;
  readonly authorizationHeader: string;
  /** Omit preview_* instructions when the user withholds agent browser access. */
  readonly browserToolsAvailable: boolean;
  readonly capabilities?: ReadonlySet<string>;
  readonly agentDeviceEnvironment?: Readonly<Record<string, string>>;
  /** True while a delegated task this thread started will wake it with its result. */
  readonly hasPendingWake?: Effect.Effect<boolean>;
  /** The user's servers and skill switches; absent means none. */
  readonly tools?: McpProviderSessionTools;
  readonly mcpProject?:
    | { readonly id: ProjectId; readonly servers: ReadonlySet<string> }
    | undefined;
  /**
   * Labs MCP gateway: whether T3 must sign this routed server in again before it can serve it.
   * Only then should Settings offer sign-in for a failed startup.
   */
  readonly gatewaySignInRequired?: (server: string) => Effect.Effect<boolean>;
}

/** Whether `withAgentDeviceEnvironment` puts the `viewcode-browser` CLI on this session's PATH. */
export function browserCliAvailable(config: McpProviderSessionConfig | undefined): boolean {
  return (
    config?.browserToolsAvailable === true &&
    config.browserEndpoint !== undefined &&
    config.browserCliShimDir !== undefined
  );
}

export function withAgentDeviceEnvironment(
  base: NodeJS.ProcessEnv,
  config:
    | (Pick<McpProviderSessionConfig, "agentDeviceEnvironment"> &
        Partial<
          Pick<
            McpProviderSessionConfig,
            | "reviewEndpoint"
            | "reviewCliShimDir"
            | "authorizationHeader"
            | "browserEndpoint"
            | "browserCliShimDir"
            | "browserToolsAvailable"
            | "cliPathSeparator"
          >
        >)
    | undefined,
): NodeJS.ProcessEnv {
  const extra = config?.agentDeviceEnvironment ?? {};
  const review =
    config?.reviewEndpoint === undefined || config.authorizationHeader === undefined
      ? {}
      : {
          VIEWCODE_REVIEW_ENDPOINT: config.reviewEndpoint,
          VIEWCODE_REVIEW_AUTH: config.authorizationHeader.replace(/^Bearer /, ""),
        };
  const browser =
    config?.browserToolsAvailable === true &&
    config.browserEndpoint !== undefined &&
    config.authorizationHeader !== undefined
      ? {
          VIEWCODE_BROWSER_ENDPOINT: config.browserEndpoint,
          VIEWCODE_BROWSER_AUTH: config.authorizationHeader,
        }
      : {};
  if (
    Object.keys(extra).length === 0 &&
    Object.keys(review).length === 0 &&
    Object.keys(browser).length === 0
  )
    return base;
  const separator = extra.PATH_SEPARATOR ?? config?.cliPathSeparator ?? ":";
  // Windows spells it `Path`; a second `PATH` beside it leaves which one wins to chance.
  const pathKey = Object.keys(base).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  const basePath = base[pathKey];
  const { PATH: deviceShimDir, PATH_SEPARATOR: _separator, ...rest } = extra;
  const shimDir = [
    deviceShimDir,
    config?.reviewCliShimDir,
    ...(config?.browserToolsAvailable === true ? [config.browserCliShimDir] : []),
  ]
    .filter(Boolean)
    .join(separator);
  return {
    ...base,
    ...rest,
    ...review,
    ...browser,
    ...(shimDir ? { [pathKey]: basePath ? `${shimDir}${separator}${basePath}` : shimDir } : {}),
  };
}
