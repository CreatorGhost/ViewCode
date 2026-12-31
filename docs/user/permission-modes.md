# Permission modes

Permission modes control when an agent must ask for your approval before running commands or editing files. Set the mode per thread from the composer (`mod+shift+a` or the model picker's **Permissions** menu).

Configure the default for new threads in **Settings → Threads → New threads → Permissions**.
Projects can override the environment default. New threads use this setting rather than the mode
of the thread you were viewing. New installations start with **Ask when unsure**; installations from before
Ask when unsure became the default keep **Never ask**. Existing threads and modes you choose in a draft keep
their permissions. Administrators can cap available modes with a
[managed policy](./managed-policy.md#permission-modes).

| Mode                | Behavior                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------- |
| **Ask me first**    | Asks before every edit and command.                                                       |
| **Edit freely**     | Edits files without asking; asks before running commands and other actions.               |
| **Ask when unsure** | Uses the provider's automatic review to approve routine actions and ask about risky ones. |
| **Never ask**       | Runs everything without asking.                                                           |

These modes were called Supervised, Auto-accept edits, Auto and Full access. Settings files, [managed policy](./managed-policy.md#permission-modes) and agent tools still use the technical names `approval-required`, `auto-accept-edits`, `auto` and `full-access`.

Permission modes never stop an agent from asking clarifying questions. Subagent approval requests appear in the parent conversation with the subagent's name so you can approve without switching threads.

## Remembering ViewCode tool approvals

When Codex asks to run a built-in ViewCode tool, such as starting a delegate, choose **Always allow in this project** to remember your approval for that tool and Codex instance. New threads in the same project use the saved approval.

Open **Settings → Tools → ViewCode tools** to revoke an approval. On mobile, open **Settings → Threads → ViewCode tools**. **Reset all** clears the approvals shown by your current filters.

## Git push hooks below Never ask

When an agent below **Never ask** opens a PR using ViewCode's built-in pull request tool and the push would execute local Git hooks (`pre-push`, `reference-transaction`, or `hook.<name>.command`), ViewCode prompts you every time—naming the branch and hook files/commands—before pushing.

- Declining cancels the push. There is no "always allow" option, and Plan mode prompts too.
- Providers that can't show this prompt push without running hooks and inform the agent.
- Direct shell commands (`git push`, `gh pr create`) follow the provider's normal command approval rules instead.

## Provider differences

Providers enforce permissions differently, and some read-only actions proceed even in **Ask me first**:

- **Ask when unsure**: Supported by Codex, Claude, Grok Build, Antigravity (account-dependent; falls back to Ask me first if unavailable), Muse Code, fx, and GitHub Copilot. Providers without an equivalent (including OpenCode) fall back to asking.
- **Claude** can block dangerous commands or ask even in Never ask. Replying during an approval declines it with your feedback. Check **Needs you** for blocked work.
- **Codex** follows managed sandbox restrictions. If Never ask becomes unavailable an existing thread can run Ask me first instead. Network restrictions can still prompt.
- **Grok Build**: Restricted modes enable the SDK sandbox where supported. See the [Windows permission limits](./providers-grok.md#capabilities-and-limits).
- **fx**: No **Edit freely**; **Never ask** requires fx 0.0.14+ (otherwise falls back to Ask me first).
- **Muse Code**: No **Edit freely** (falls back to Ask me first).
- **Kiro**: Only **Ask me first** and **Never ask** (other modes fall back to Ask me first). In Ask me first, Kiro also asks you to review turn file changes; see [Kiro](./providers-kiro.md#permission-modes).
- **Antigravity**: May still send native approval prompts in **Never ask**.
- **GitHub Copilot**: In every mode, reads workspace files and runs commands it considers read-only without asking; see [GitHub Copilot](./providers-copilot.md#permission-modes).
- **ACP Registry agents**: ViewCode answers their approval requests according to the selected mode; see [ACP Registry permissions](./providers-acp.md#permissions-and-terminals).

- **Droid**: Uses its autonomy levels: **Ask me first** auto-approves reads, **Edit freely** uses low autonomy, **Ask when unsure** medium and **Never ask** high, capped at what your organization allows.
- **Devin**: Approves file edits itself outside **Never ask** and asks before other actions, so **Ask me first**, **Edit freely** and **Ask when unsure** behave the same there; **Never ask** uses its Bypass Permissions mode.
- **Pi**: Has no permissions of its own; ViewCode asks before any tool that is not a read, and **Ask when unsure** behaves like **Ask me first**.
- **Command Code**: Cannot ask for approval. Outside **Never ask** it reads and answers, but its file edits and shell commands are blocked and show as declined; the access menu says so. Choose **Never ask** for Command Code threads that should change files.

See the [provider guides](./install.md#providers) for provider-specific setup and limits.
