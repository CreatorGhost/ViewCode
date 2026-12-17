# Claude

ViewCode drives your Claude Code installation, login, skills, and plugins.

## Set up Claude Code

Click **Set up** next to Claude Code in the Welcome wizard, or open Claude Code in **Settings → Providers**. ViewCode installs Claude Code with Anthropic's installer if it is missing, then starts Claude Code's own sign-in.

- Sign-in happens at claude.ai in your browser. ViewCode never asks for your Claude password.
- **Another device**: claude.ai shows a code after you sign in. Paste it into ViewCode.
- **Sign-in method**: Choose **Claude subscription** or **Anthropic Console**.
- You can still run `claude auth login` yourself, or choose **Do it in a terminal instead**. See [provider setup](./install.md#providers).

## Multiple accounts and presets

In **Settings → Providers**, **Add another account** on a Claude instance creates a
separate config directory (or uses one you choose) and opens a terminal running
`claude auth login` for it. **Sign in** on an instance reruns the login.

To set it up by hand, isolate separate Claude accounts or router presets with distinct `CLAUDE_CONFIG_DIR` directories:

```bash
mkdir -p ~/.claude_personal
CLAUDE_CONFIG_DIR=~/.claude_personal claude auth login
```

Add a second Claude instance in **Settings → Providers** (or **Add Claude account** on mobile) pointing **CLAUDE_CONFIG_DIR path** to `~/.claude_personal` (leave empty for the default directory). Always use `CLAUDE_CONFIG_DIR` rather than `HOME` so system keychain paths stay intact.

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

- **Auto-compact threshold**: Set **Auto-compact after** (`100000`–`1000000` tokens) in the Claude instance settings to trigger summarization earlier without changing the model's context window.
- **Background compaction** in **Settings → Labs** lets T3 prepare a summary on a copy of the conversation. Each summary [counts toward Claude usage](https://code.claude.com/docs/en/settings-reference#precomputecompactionenabled), even if you never use it. Set `"precomputeCompactionEnabled": false` in Claude's settings to skip background summaries while keeping automatic and manual compaction.
- **Manual compaction**: Send `/compact` in chat.
- **Idle compaction (>200k tokens)**: Configure **Settings → Providers → Advanced → Compact idle threads** (overridable per instance):
  - **When you return** (default): Shows a **Compact** chip next to Send once Claude's prompt cache expires (~1 hour on subscriptions, 5 min on API/Bedrock/Vertex). Click it to switch to **Keep** if you want full history.
  - **Before the cache expires (beta)**: Automatically sends `/compact` shortly before the cache expires while history is still cached (falls back to **When you return** if missed).
  - **Never**: Disables idle compaction prompts.
  - **Scheduled tasks**: A task that continues the same thread sends `/compact` right after its run when its next run comes after the cache expires. **Never** turns this off.

Web and desktop also offer **Compact now** from the usage ring beside the send button.

## Prompt cache notice

Claude keeps a conversation's prompt cached for about 5 minutes (1 hour when the
extended cache is in use). Sending to a conversation over 100k tokens after the cache
has expired re-reads it all at full price, so ViewCode shows a notice above the
composer with the approximate size and cost. It only warns: sending works as usual.
Choose **Compact first** before sending, when compaction is available, to resend less.
Dismiss the notice to stop it for that thread. When ViewCode can't tell which lifetime applies, the notice
says the cache is _likely_ expired.

## Steering, usage limits, and tasks

- **Steering**: If Claude hasn't read your message and a shell command or subagent has been running for three seconds, T3 asks Claude to move that work to the background. Claude can then read your message while the work continues. Other tools may need to finish first. If Claude exits or drops the message, T3 queues it for the next turn.
- **Usage limits**: Mid-turn limit hits display the window and reset time; Claude holds the turn until reset, or you can stop and resume later.
- **Task lists**: Add `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in the instance's **Environment → Variables** to show Claude's task list progress in web and desktop threads.
- **Auto mode**: Uses Claude Code's native auto mode (disabled if `disableAutoMode` is set in Claude's managed, user, or project settings). See [Permission modes](./permission-modes.md).

## Skills and MCP sign-in

- **Skills**: Loaded from `<CLAUDE_CONFIG_DIR>/skills`, the project's `.claude/skills` (config dir wins on name collisions), and enabled Claude plugins (e.g. `plugin:review`). Invoke via `$`. Send `disable-model-invocation` skills one per message.
- **MCP OAuth**: When a Claude MCP server needs sign-in, open **Settings → Tools**, select **Sign in** next to the server, approve in your browser, and paste the final redirect URL into ViewCode (**Finish sign-in**). Connectors added on `claude.ai` authenticate there instead.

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
(`disableBypassPermissionsMode`), Full access runs as Auto-accept edits for
Claude, and the access menu says so. Claude then asks before running commands
and before computer use. If Claude Code refuses a mode for a reason ViewCode
could not see ahead of time, the thread says so and Claude asks before editing
files or running commands for the rest of the session.

## Claude in Chrome

When the [Claude in Chrome extension](https://code.claude.com/docs/en/chrome) is installed in a common Chrome, Edge, Brave, or other Chromium browser profile on the machine that runs Claude, new Claude sessions start with Claude in Chrome on. Ask Claude to use your browser when a task needs your signed-in sites. Claude still uses ViewCode's own browser for normal preview work.

- You need a direct Anthropic `/login` plan. The extension must be on and signed in to the same Claude account. Claude Code keeps Chrome off for API keys, `setup-token`, Bedrock/Vertex, WSL, and organizations that block it. The first connection can ask you to restart your browser.
- ViewCode looks for the extension only on the machine that runs Claude. Claude Code picks the browser it connects to.
- If ViewCode does not find your browser profile, add `--chrome` to **Launch arguments**.
- To turn it off, add `--no-chrome` to **Launch arguments**. You can also set `CLAUDE_CODE_ENABLE_CFC=0` in the instance's **Environment → Variables** or in your user or managed Claude settings. Or turn off **Enabled by default** in Claude Code's `/chrome` menu.
- Turning off **Settings → Browser → Agent browser access** only stops ViewCode from turning it on automatically. Your explicit Claude in Chrome settings still apply. Project settings cannot turn it on.
- Claude acts on sites under your normal Claude permissions. Your permission mode and rules decide when it asks first.

## OpenRouter and local routers

Create a separate Claude instance with its own config directory (e.g. `~/.claude_openrouter`, after running `/logout` if it had a cached Anthropic login) and set **Environment variables**:

| Variable               | Value                                    |
| ---------------------- | ---------------------------------------- |
| `ANTHROPIC_BASE_URL`   | `https://openrouter.ai/api`              |
| `ANTHROPIC_AUTH_TOKEN` | Your OpenRouter API key (mark Sensitive) |
| `ANTHROPIC_API_KEY`    | Explicitly empty                         |

Select the model you want in ViewCode. For an OpenRouter model outside the built-in
list, open that Claude instance in **Settings > Providers** and add its full model
ID with **Add custom model**. `ANTHROPIC_DEFAULT_*_MODEL` variables map Claude Code
aliases such as `sonnet`; they do not replace the explicit model ID selected in
ViewCode. Custom models may have fewer effort, thinking, or context controls than
built-in models. See the [OpenRouter Claude Code guide](https://openrouter.ai/docs/cookbook/coding-agents/claude-code-integration) or [Claude Code Router](https://github.com/musistudio/claude-code-router) for local router setup.
