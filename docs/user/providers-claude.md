# Claude

Choose **Set up** on Welcome or **Settings → Providers → Claude Code**. Choose **Claude subscription** or **Anthropic Console** and sign in at claude.ai. For a remote host paste the returned code into ViewCode. Alternatively run `claude auth login` there.

## Multiple accounts and presets

In **Settings → Providers**, **Add another account** on a Claude instance creates a
separate config directory (or uses one you choose) and opens a terminal running
`claude auth login` for it. **Sign in** on an instance reruns the login.

To set it up by hand, isolate separate Claude accounts or router presets with distinct `CLAUDE_CONFIG_DIR` directories:

```bash
mkdir -p ~/.claude_personal
CLAUDE_CONFIG_DIR=~/.claude_personal claude auth login
```

Add a second Claude instance with **Add an AI account → Claude** in **Settings → Providers**, opening **More** to point **Config folder** to `~/.claude_personal` (left empty, the account gets a config directory of its own and you sign in to it). Always use `CLAUDE_CONFIG_DIR` rather than `HOME` so system keychain paths stay intact.

To move a chat yourself, open the usage ring beside **Send**. **Other accounts** lists your other accounts for that provider with how much of their limit they have used; **Use this account** moves the chat there for its next message, carrying the conversation over. **Add another Claude account** in the same card adds and signs in a new account without going to Settings.

To have threads move between your accounts on their own, turn on **Settings → General → Usage limits → Switch accounts near the usage limit**. Once a thread's account has used the chosen share (90% by default) of its 5-hour or weekly limit, its next message goes to the account with the most usage left, carrying the conversation over. If the limit stops a turn first, the thread continues on that account at once instead of waiting for the reset. An account is only chosen when it offers the same model and has a recent usage reading. The same setting works for other providers you have more than one account for, such as Codex.

- Existing threads can only switch between Claude instances sharing the same config directory. Separate account directories stay isolated, including their local conversation state; Claude does not have Codex's shared-home and shadow-home arrangement.
- Put API keys and endpoint overrides in **Environment variables** (not **Launch arguments**).
- Paths in `--settings` and `--append-system-prompt-file` expand `~` to the server's home directory; other relative paths resolve from the thread's workspace.
- Claude Code's verbose mode can stay enabled when you use Claude for text generation. On a remote connection, ViewCode uses the Claude configuration on the connected server.

## Context window

Models that offer both a 200k and a 1M context window show a **Context Window**
choice under the effort slider in the model picker (in model settings on mobile).
The picker shows the current one next to the effort, for example "High · 1M".
Switching it mid-conversation keeps the conversation: Claude resumes the same
session with the new window.

## Compact long conversations

Send `/compact` or set **Auto-compact after** on the instance. For threads over 200k tokens use **Settings → Providers → Advanced → Compact idle threads**. Choose **Keep** at send time for full history, or **Never** to disable idle and scheduled compaction. **Settings → Labs → Background compaction** can use tokens even for unused summaries. Set `"precomputeCompactionEnabled": false` in Claude settings to skip them.

Web and desktop also offer **Compact now** from the usage ring beside the send button.

## Prompt cache notice

Claude keeps a conversation's prompt cached for about 5 minutes (1 hour when the
extended cache is in use). Sending to a conversation over 100k tokens after the cache
has expired re-reads it all at full price, so ViewCode shows a notice above the
composer with the approximate size and cost. It only warns: sending works as usual.
Choose **Compact first** before sending, when compaction is available, to resend less.
Dismiss the notice to stop it for that thread. When ViewCode can't tell which lifetime applies, the notice
says the cache is _likely_ expired.

## Skills and MCP sign-in

Use `$` for skills from `<CLAUDE_CONFIG_DIR>/skills`, project `.claude/skills` or plugins. The config directory wins name conflicts. Send `disable-model-invocation` skills one per message. Claude expands only the last skill you mention.

For connectors added on claude.ai, sign in on claude.ai. For MCP servers in **Settings → Tools**, choose **Sign in**, approve in the browser and paste the redirect into **Finish sign-in**.

## Managed (MDM) machines

Some organizations install a managed MCP configuration for Claude Code
(`managed-mcp.json`, for example under `/Library/Application Support/ClaudeCode/`
on macOS). Claude Code then only loads the MCP servers your organization lists
and refuses any other, including ViewCode's. ViewCode respects that policy: it
starts Claude without its own tools and shows a notice on the thread.

Editing, search, the terminal and git work as usual. What is unavailable in
those Claude chats is ViewCode's tool server: browser preview, devices, linking
pull requests to the thread, and ViewCode agents (Claude cannot spawn or message
them; you can still create child agents from the sidebar). Other providers are
not affected.

To get the tools back, ask your IT team to add ViewCode's MCP server to the
managed configuration. To run Claude without ViewCode tools on purpose, turn on
**Run Claude without ViewCode tools** in Settings → Providers → Claude.

If your organization's managed settings turn off bypass permissions
(`disableBypassPermissionsMode`), Never ask runs as Edit freely for
Claude, and the access menu says so. Claude then asks before running commands
and before computer use. If Claude Code refuses a mode for a reason ViewCode
could not see ahead of time, the thread says so and Claude asks before editing
files or running commands for the rest of the session.

## Claude in Chrome

Install [Claude in Chrome](https://code.claude.com/docs/en/chrome) on the host and sign in to the same direct Anthropic account. New sessions can use your signed-in browser. API keys, setup tokens, Bedrock, Vertex, WSL and some organizations don't support it.

If detection fails add `--chrome` to **Launch arguments**. To disable, replace it with `--no-chrome` and restart the session. **Agent browser access** only controls automatic enablement.

## OpenRouter and local routers

Create a separate Claude instance with its own config directory (e.g. `~/.claude_openrouter`, after running `/logout` if it had a cached Anthropic login) and set **Environment variables**:

| Variable               | Value                                    |
| ---------------------- | ---------------------------------------- |
| `ANTHROPIC_BASE_URL`   | `https://openrouter.ai/api`              |
| `ANTHROPIC_AUTH_TOKEN` | Your OpenRouter API key (mark Sensitive) |
| `ANTHROPIC_API_KEY`    | Explicitly empty                         |

Add unlisted OpenRouter models via **Add custom model** in the instance settings. `ANTHROPIC_DEFAULT_*_MODEL` variables map Claude Code
aliases such as `sonnet`; they do not replace the explicit model ID selected in
ViewCode. Custom models may have fewer effort, thinking, or context controls than
built-in models. See the [OpenRouter Claude Code guide](https://openrouter.ai/docs/cookbook/coding-agents/claude-code-integration) or [Claude Code Router](https://github.com/musistudio/claude-code-router) for local router setup.

**CLIProxyAPI**: To keep Claude's prompt cache working through a [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) hub:

1. Add `t3-code` to `upstream.claude.header-defaults.native-entrypoints` in the hub's config. Without it, the hub rewrites ViewCode's requests, and a thread can write most of its conversation to the cache again.
2. Then add `ENABLE_PROMPT_CACHING_1H=1` to the Claude instance's **Environment variables**. Without it, the cache lasts 5 minutes instead of 1 hour.
