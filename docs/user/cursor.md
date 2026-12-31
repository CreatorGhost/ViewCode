# Cursor (Grok Build)

Cursor's integration now appears as **Grok Build** in Settings and the model picker; see
[Grok Build](./providers-grok.md) for sign-in and upgrade notes. Provider IDs
still use `cursor`. Cursor runs inside the ViewCode server through the official
[`@cursor/sdk`](https://cursor.com/docs/api/sdk/typescript) package, with its own sign-in. Nothing
else needs installing.

ViewCode used to offer a second way to run it, Cursor's own `cursor-agent` CLI, chosen under a
**Runtime** setting. That choice was removed in December 2026. An instance that was set to the CLI
now uses the SDK: sign in once in **Settings > Providers > Grok Build**, and existing threads
continue in a fresh Cursor conversation with their history carried over as context. On a
company-managed Mac whose security software stops ViewCode when it runs Cursor's tools itself,
Cursor no longer works; see
[managed Macs](../operations/managed-macos.md#cursor-agent-runtime-removed-december-2026).

## Prerequisites

- Node.js 22.13 or newer. The repository's supported Node version satisfies this requirement.
- A sign-in in **Settings > Providers > Grok Build**, or a Cursor API key in `CURSOR_API_KEY`.
- A model Cursor accepts. `auto` is Cursor's `default` model.

ViewCode uses the SDK's local-agent runtime so runs operate in the selected ViewCode
workspace. Cursor cloud agents need repository and cloud-environment configuration that ViewCode does
not expose yet.

## Sign in

Choose **Sign in**, then open the sign-in page and complete it in your
browser. ViewCode updates automatically when sign-in finishes. This works when connected to a remote
environment too. On mobile, use **Settings > Provider accounts** for an already configured Cursor
instance.

Each instance keeps its own login on the environment that runs it, separate from your Cursor
editor and CLI login. A configured `CURSOR_API_KEY` overrides browser sign-in; remove that override
to use the browser flow.

Use **Change account** or **Sign out** in the same settings section. Both stop that
instance's running threads and keep their history. Sign-out forgets the saved credential; to revoke
the generated key before it expires, remove it from your Cursor dashboard's API keys.

## Capabilities

The adapter supports:

- creating and resuming local Cursor agent threads;
- changing the model and model parameters between turns;
- assistant text, reasoning, tool activity, plans, and todo streaming;
- thread-scoped ViewCode MCP tools;
- image attachments;
- interruption, queued app messages, and in-turn steering;
- provider conversation snapshots through `Agent.messages.list()`;
- Cursor `task` subagents, projected as read-only child app threads with their tool activity and
  final result.

The public SDK does not currently expose native agent fork or interactive approval callbacks. A
text-only steer reaches the current run without restarting it. When Cursor cannot deliver the
steer, the same message is queued for the next turn after this run finishes. If you press Stop, that
follow-up stays held until you resume the queue. Steers with attachments and provider or runtime
changes that must apply immediately interrupt and restart the run.

Same-provider Cursor forks use the orchestrator's portable full-thread context handoff into a fresh
Cursor agent. **Edit from here** and checkpoint rollback rewind the same Cursor agent to just before
the selected message, as `cursor-agent`'s `/rewind` does, so it keeps its exact earlier history.
Rewinding to the thread's first message starts a fresh Cursor agent instead. The SDK has in-process
custom callback tools, but the V2 adapter intentionally uses the authenticated, thread-scoped MCP
server instead.

Portable handoffs summarize eligible timeline items and can omit the end of long messages. Read
[Context in portable handoffs](./portable-handoffs.md) before using a fork for work whose exact
instructions must carry forward.

Cursor task events include an `agentId`, but the local SDK does not register that identifier as a
resumable agent: `Agent.resume()` returns `AgentNotFoundError`. The adapter therefore does not attach
a provider thread to native task projections or advertise subagent thread IDs. A projected child is
read-only: send messages from the parent thread.

Runtime modes map to the controls the local SDK exposes: full access disables its sandbox, while
restricted modes and explicit non-full-access sandbox policies enable it. Explicit approval policy
overrides also control Cursor Auto-review. Auto-review is not represented as an interactive ViewCode
approval flow. On Windows the SDK has no filesystem sandbox, so **Ask when unsure** and **Ask me first** run
without filesystem isolation when Auto-review is enabled, and **Edit freely** cannot start.

## MCP servers and plugins

Custom Cursor MCP servers and plugins are not configured in ViewCode. They load from the
environment machine's Cursor config when the agent opens: user `~/.cursor/mcp.json` and installed
plugins under `~/.cursor/plugins`. A project's own Cursor config, including its `.cursor/mcp.json`,
loads only in **Never ask**; in the other [permission modes](./permission-modes.md) a checkout
cannot start MCP servers. OAuth MCP servers need credentials: run `agent mcp login <server>` from
the project root before starting a session. After you add or change skills, plugins, or MCP logins,
use **Restart agent session** from the command palette.

## Replay And Live Testing

Cursor replay fixtures preserve the SDK boundary: agent open/resume, sends, ordered `onDelta`
updates, terminal results, cancellation, message snapshots, and close. The real V2 adapter,
orchestrator, event store, projections, and checkpoint logic still run in tests.

Record a fixture against the real SDK with:

```bash
pnpm --filter t3 record:cursor-replay --scenario simple
```

Use `--out <path>` to record a temporary probe without replacing a checked-in fixture. Supported
scenarios are listed by the recorder when an invalid scenario is supplied.
