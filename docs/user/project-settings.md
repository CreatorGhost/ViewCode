# Project settings and scheduled tasks

Use the Settings filter to select a machine or project. **All environments** changes connected machines only. **Mixed** means they disagree. Choose the layers icon to inspect overrides. **Inherit** falls back from project to environment, then [`t3.json`](./t3-json.md), then built-in defaults. Appearance and confirmations stay on this device.

In **Settings → Projects** pin, archive or restore a project (under **Organize** on mobile). Connect every machine with that project first. Archiving keeps threads, files and settings.

## Worktree settings

In **Settings → Worktrees**, choose branch naming, submodule depth and the location for new worktrees. If a folder inside another repo can't start a worktree, add the repo root or initialize and commit a separate repo there.

For sparse checkout set `worktreeSparsePatternsPath` in `t3.json` to a repo-relative file of non-cone Git patterns (Git 2.35+). Select **Skip** for submodules to avoid initializing excluded ones. See [multi-repo projects](./multi-repo-projects.md).

- **Branch naming**: Choose a static prefix (default `vc/`), model-selected semantic prefix (`feat/`, `fix/`), or custom instructions. Falls back to the temporary branch name if generation fails or collides.

### Storage cleanup

**Settings → Worktrees → Cleanup** is off by default. Choose inactivity, settlement or merge rules. **Settings → Maintenance → Cleanup → Delete now** runs them immediately. Active sessions and shared worktrees are protected.

- **Uncommitted changes** protects tracked edits and untracked files. **Edited tracked files** protects only tracked edits. To keep ignored files like `.env` choose **Any local files**. Even protected worktrees can lose ignored `node_modules` and, except under **Any local files**, tagged caches. Reinstall dependencies manually.
- Sending another message recreates a removed worktree on its branch or commit. **Scratch files have no Git recovery.** Inactivity and settlement rules also apply to scratch folders unless they contain a repository or enabled scheduled task.

## Project color

Give each project its own color so you can see which project you are working in. Right-click a
project folder in the sidebar or its button in the app rail and choose **Project color…**, or pick
one under **Project color** in the project's settings. Colors already used by another project
carry a dot. The chat's top bar, the project's tabs, its rail button and its sidebar folder then
show that color. Choose **Default** to restore the normal look. On mobile, pick a color under
**Color** in the project's overview settings; the project's folder on Home shows it.

## Keep the default branch current

Enable **Settings → Source control & issues → Automatically pull** for clean default branches with an upstream. Local changes or commits block the fast-forward.

## Scheduled tasks and webhooks

To run what you typed later, click the clock beside **Send**, pick **Once**, **Every morning**, **Weekdays** or **Every week**, set the time and click **Schedule**. The task uses the composer's project, model and workspace (in a chat that runs in a worktree, that worktree), and your text stays in the composer. A task carries text only, so the clock hides while files are attached. On desktop and web; the clock also hides in a narrow composer.

For the full form, open **Settings → Scheduled tasks** or run **Schedule a task…** from the command palette. It asks for a prompt and a schedule; the name comes from the prompt. Everything else (name, environment, destination, workspace, model, intervals, webhooks, gate script) is under **More**. Under **More → Destination**, choose a new thread each run, continue one conversation or start fresh in the same thread. **Queue** waits for an active turn. **Steer or start** sends during it where supported. Settle the target to hide it. Archiving blocks runs and deleting it deletes bound tasks.

- **Once** uses your local time and catches up when the server returns. Recurring fixed times use the environment's time zone. A slot more than ten minutes late is missed.
- Use **Run now** to test (except webhooks). Pause or resume from the list. Successful silent checks can settle without a notification.

### Webhook automations

Choose **On webhook** as a task's schedule to trigger runs from external services (e.g., GitHub PR or CI events). The sender needs a reachable HTTPS route to the server, such as a [T3 Connect](./remote-access.md) tunnel or an HTTPS address you manage. Copy the URL from the editor when one is available; otherwise combine its displayed path with your HTTPS address. Click **Rotate** to invalidate and replace the URL.

- **Prompt placeholders**: Insert `{{body.path}}`, `{{headers.name}}`, `{{query.name}}`, `{{body}}`, or `{{request}}`. Missing values render empty.
- **Untrusted input protection**: Placeholder values are wrapped in `<webhook-data-…>` tags, and `$`/`@`/leading `/` tokens are neutralized so untrusted payloads can't invoke skills or commands. This helps the agent tell request data from your instructions, but it doesn't guarantee the agent ignores what the text says. Without a signature, anyone with the URL can start a run with any content.
- **Signatures** (web/desktop setup): Enable **Require signature** to verify HMAC signatures (for GitHub, keep `x-hub-signature-256`, hex, and `sha256=` prefix with the same secret and `application/json`).
- **Filters**: Add conditions (using paths without braces, e.g. `headers.x-github-event` equals `pull_request`, or `body.action` is one of `opened, reopened`). All filters must match; non-matching requests are logged as **Filtered**.
- **Deduplication & coalescing**: Set a **Duplicate request key** (e.g. `{{headers.delivery-id}}`; ignores repeats for 7 days) or a **Coalesce key** with a 10–3600s window (default 120s; runs once with the latest payload when the window closes). Coalesced updates are rate-limited to 60/min (`HTTP 429`).
- **Offline delivery**: By default, offline environments return an error. Enable **Settings → Sharing & access → Hold webhooks while offline** to buffer T3 Connect webhooks for up to 24 hours, and optionally set **Skip requests older than** on the task.
- **Debugging**: Open **Deliveries** from a task's menu (web/desktop) to inspect recent payloads and rendered prompts.
