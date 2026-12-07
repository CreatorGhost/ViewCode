# Working with threads

Use a separate thread for each task. Choose **New worktree** when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so ViewCode blocks branch switches while one is running.

## Start a thread

- **Web and desktop**: **New thread** opens the project picker when you have multiple open projects (unless the sidebar is filtered to one project). `Shift`-click to start in the current project. To reuse an existing worktree, choose **New thread in this worktree** from the branch toolbar.
- **Mobile**: **New thread** uses the current, filtered, or last-opened project. Disable **Settings → General → Use last project** to pick every time.
- **Defaults**: New threads inherit your last model and mode unless the project sets its own model default.

When you change a new thread's project, ViewCode stays in the current environment if that
project exists there. Otherwise it selects an environment that has it.

The **New** menu at the top of the sidebar starts a **New chat** (Shift-click it to start in
the current project), a **New folder** (a new Git project from a name, on servers set up for
that), or **Add project** for an existing folder or a clone.

### Start without a project

Threads don't require a project. Pick **No project** (or press `mod+alt+n` on web/desktop) to start a scratch thread in `~/.viewcode/scratch/<date>-<slug>-<id>`.

Each thread without a project works in its own folder under `~/.viewcode/scratch` (the
`scratch` folder of your ViewCode home), named after its date, the first words
of its first message, and a short id, like
`2026-09-25-convert-these-pngs-to-webp-a1b2c3d4`. Deleting a thread keeps its
folder, so the files the agent wrote stay until you delete them. Branch, worktree, and diff controls stay hidden because
these folders are not Git repositories. This is unavailable when the data
directory itself sits inside a Git checkout.

Choose **Turn into project** from the thread menu to promote the folder into a real project in place, then **Initialize Git** if needed.

### Start in the background and multi-model runs

- **Background start** (web/desktop): Press `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) in a new thread to submit it and immediately open another draft with the same workspace mode and base branch.
- **Send and go to next** (web/desktop): Press the same shortcut in an existing idle thread to send and open the next thread in the list. After the last thread, it opens a new thread. If your send shortcut already requires `Cmd/Ctrl+Enter`, add `Shift`.
- **Same prompt, multiple models** (web/desktop, Git projects): `Shift`-click models in a new thread's model picker to select several. Sending starts a separate thread and worktree for each model.

## Move a thread on the same machine

Choose **Move to project…** from an idle thread's menu or the command palette. The thread keeps its conversation and link. The next message runs in the destination project folder. Files stay in the folder where you left them.

If a turn fails because its workspace folder is missing, ViewCode pauses sending and shows recovery options at the end of the conversation. If you restore the folder yourself, use **Check again** to re-enable sending.

- **Change project folder** opens the folder picker on the thread's machine. Threads that use the project folder pick up the new path. For a thread in a missing worktree, **Choose folder** changes that thread's workspace.
- **Continue without project** moves only this thread to an empty folder managed by ViewCode. Use **Move to project…** when you want to attach it to a project again.

## App rail and open-thread tabs

On web and desktop, a slim rail at the far left stays visible even when the thread sidebar
is collapsed. Its top lists your projects: click one to show only its threads in the sidebar
and open your work there (the thread you last viewed in it, else its most recent thread, else a
new thread). Picking a project from the sidebar's project menu does the same. Click **All
projects** to show everything again. While one project with a colour is shown, the rail,
the sidebar, the open thread's row and the composer's glow take on that colour; turn this off
in **Settings → Appearance → Project colour**. An amber count marks a project with
threads waiting for your approval or input, and a small dot one with threads working. Its
bottom holds one ring per enabled provider account in the environment of the open thread
(your local environment when no thread is open). A ring shows how much of that
account's most constrained usage limit is left (green, blue, amber, red as it runs out); hover
it for every limit and its reset time, or click it to open **Usage**. Below the rings are
**Settings**, **Pull Requests** (when the environment supports them), and **Connect phone**. On
a phone these stay in the sidebar sheet.

Once you have opened a second thread, tabs appear above the chat. Click a tab to switch,
click its **x** or middle-click to close it. Tabs are remembered per environment. Hold
`Ctrl` and press `Tab` (`Shift+Tab` to go back) for a list of recent threads; release
`Ctrl` to switch. `ctrl+pagedown` / `ctrl+pageup` move between tabs and `mod+alt+w`
closes the current one; all three are in the command palette and can be rebound in
[Keybindings](./keybindings.md). A tab carries the same status marks as its sidebar row (a
hand when the thread needs your approval or input, a spinner while it works, an alert when it
failed), and a child agent's tab names its lead first, such as `Printer Setup › sol-tuning-api`.

Hovering a thread row shows its status and last activity, branch, model, and linked pull
requests; hovering a project header shows its path and thread count.

## Sidebar layout and organization

- **Resize or hide** (web/desktop): Drag the sidebar's right edge past its minimum width to hide it; hover the left window edge and click or drag the handle to bring it back.
- **Drop files onto a thread** (web/desktop): Drag files from your computer onto any thread row to open it and attach them to its composer.
- **Pin and reorder**: Pin a thread from its menu or drag threads between **Pinned**, **Active**, and **Settled** (or drag out of **Snoozed** to wake). On mobile, use **Arrange threads** or **Move up / Move down** in the thread menu. Custom order syncs across devices (requires an up-to-date server).
- **Undo** (web/desktop): Unpinning, settling, snoozing, archiving, or discarding a draft shows a 5-second **Undo** toast (`mod+z`).
- **Titles**: Choose **Regenerate title** from a thread's menu, or customize title style in **Settings → Threads → Text generation → Thread title instructions** (global or per-project).

### Working section (beta)

Enabled by default (**Settings → General → Working section**, per device). Unpinned threads that are actively running—or waiting on subagents, watched PRs, or monitors—collapse into a **Working** section below Active, and return to the top of Active when they finish, fail, or need input.

On web and desktop, drag a thread in **Active** to change its position. When a thread returns from **Working**, it goes to the top of **Active**. The other threads keep their order.

New threads appear above the active threads you have arranged. Until you arrange the list, a
thread you send a message to also moves to the top; once you have dragged or moved threads, they
keep the positions you gave them. Settling clears a thread's active position, so using
**Un-settle** returns it to the top. Pinning and snoozing preserve its active position until you
move it again. An agent working in a thread does not change the order. The settled shelf continues
to use settlement time.

If dragging is unavailable for one environment, update the ViewCode server running in that
environment. Pinned and active reordering require server support. Threads from older servers keep
their default order until the server is updated.

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web, desktop, or mobile (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed and Settled stay below. In this mode, the Working section and active thread reordering are disabled (dragging a thread onto the composer on web/desktop still works).

## Settle, snooze, and archive

| Action      | When to use          | Effect                                                                                                                                         |
| ----------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Settle**  | Task is done for now | Moves to **Settled**; stays searchable; any new message reactivates it. Closes idle terminals (and stops actions with `stopOnSettle: true`).   |
| **Snooze**  | Defer until later    | Hides until wake time (thread keeps working in the background). Wakes early on approvals, questions, errors, or new messages.                  |
| **Archive** | Out of the way       | Leaves sidebar and search; lives in **Settings → Archive**. Refuses new messages (including from agents and scheduled tasks) until unarchived. |

Agents connected through ViewCode can use the same server-owned metadata workflow to
rename a thread, regenerate its title, or link and unlink a pull request. These changes
appear on web, desktop, and mobile without requiring the originating browser to remain
open.

> Tip: If a scheduled task targets a thread, settle it instead of archiving—archiving causes scheduled runs to fail.

### Settlement rules and hooks

- **Automatic settlement**: By default, environments settle threads after 7 days of inactivity or when their linked PR merges/closes (even while your apps are closed). Active work, pending questions/approvals, and waited-on background work block auto-settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**.
- **Per-thread override**: Open a thread's menu → **Auto-settle behavior → Never** to exempt a single thread.
- **Drag-to-settle** (web/desktop): Press and drag down/up from a thread's **Settle**, **Un-settle**, or **Wake** button to act on a contiguous range (`Esc` cancels).
- **Offline settle/snooze**: Queues locally (**Pending** / **Waiting to sync**) and syncs on reconnect; remote changes take precedence if the thread changed in the meantime.
- **Worktree cleanup on settle**: Enable **Run in the thread's worktree when the thread settles** on a project action (or `"runOnSettle": true` in `t3.json`), e.g. `cargo clean`, to reclaim disk space automatically in worktree threads.

![Dragging down from one thread's Settle button selects the threads below it; releasing settles all of them and the Settled count goes up](./images/drag-to-settle.webp)

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

### Project folders, Needs you, and child agents

In the project-folder sidebar, settled threads collapse into one **Settled · N** row at the
bottom of their project. Click it to show them; they appear dimmed with the time since they
settled, and the sidebar remembers whether each project's row is open. A settled thread moves
back up on its own when you send it a message or it starts working again. A thread and its child
agents stay together: the lead thread decides where the group sits, so Settle and Un-settle are
offered on the lead's menu. Right-click a thread to choose **Settle thread** or **Un-settle
thread**. Opening a settled thread, for example from search, opens its project's Settled row.

Threads waiting on your approval or input gather under **Needs you · N** at the top of their
project, together with their lead thread and its other agents, and return to their usual place
once you answer. Pinned threads stay in the pinned list.

Child agents fold under their lead thread, which shows how many are working, need you, failed
or are done. They open while you are in that thread or one of its agents, and when an agent
needs your approval or input; moving to another thread folds them again. Click the counts to
open or close them yourself. An open thread lists its agents under **Working**, **Needs you**
and **Failed**, newest first, with finished ones folded under **Done (N)**; each shows how long
it has run, what it is waiting for, or when it finished.

To order a project's threads and agents differently, open the project's menu and choose **Sort
chats and agents**: **Status** (the default, described above), **Recent** (latest activity
first) or **Name**. The sidebar remembers the choice per project. On mobile, long-press the
project's header to pick one.

Under the search field, a row counts the threads and agents that **need you**, are
**working**, or finished since you last opened them (**new**). Click one to show only those, with
the threads they belong to, and **Clear** to show everything again.


## Link a pull request

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it. Linked PRs participate in auto-settlement.

## Find and reference work

To search one project, hover its folder in the sidebar and choose the search icon. Typing
narrows that project's threads, including settled threads and child agents, by title, pull
request, or message text, and opens the Settled row when a match is inside it. Press `Escape`
or the close button to clear the search. The search field at the top of the sidebar still
searches every project, settled threads included, and the shortcut at its end opens the
command palette.

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy → Thread** (or **Copy thread** on mobile) to force a thread link, or **Thread ID** for scripts and the `t3` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**).
- **Subagents**: Follow delegated work from the conversation card or **Agents**. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only; message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show/hide rows.

## Open a thread beside the one you are in

On web and desktop, subagents, side chats, and [threads on linked machines](./remote-access.md#read-a-linked-machines-threads) open as a tab in the right panel by default so your main thread stays visible.

![The right panel, highlighted, open beside a thread. Its + button opens a new tab: Browser, Terminal, Files, Diff, Pull request, Linked items, Device, or Side chat](./images/right-panel.webp)

- Hold `Cmd`/`Ctrl` while clicking (or middle-click) to open in the main view instead.
- Change the default in **Settings → Chat → Open subagents and side chats in**.
- From a right-panel tab, choose **Open in main view** to promote it.
- On mobile, they open in the inspector where available, or full screen otherwise.


## Child agents

On web and desktop, use **Agents** to follow delegated work. To start one yourself,
open a thread's menu, choose **New child agent**, and enter its name and task.
The child uses the parent's model and its own worktree. The parent needs an active
native run or at least one finished native turn; for an empty or imported thread,
send a message first. Agents can also delegate tasks and message one another.

Chats you started separately stay apart. Before an agent messages or reads another of your
chats, it asks you in its own chat; choose **Send** or **Allow** only when that chat really
needs it. The other chat may answer once without asking, and anything more asks you again.
Their messages show as small agent cards, not as your own words. An agent cannot stop,
reconfigure or answer the questions of a chat you started separately. It can still talk freely
to the chats it launched for you and to its own child agents.

Child threads appear under their parent in the sidebar. Stop on a thread also
stops the subagents it delegated to. Provider-native subagents that cannot accept
direct messages are controlled through their parent; approvals and questions are
shown there.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Find later**: Listed under **Side chats** in thread details (web/desktop) or above the composer (mobile); hidden from the main sidebar.
- **Bring results back**: Click **Add to chat** in the side chat, or `@`-mention its title in the parent composer (not readable by external OpenCode servers).
- **Lifecycle**: Closing an unused side chat deletes it. Deleting or archiving the parent thread deletes or archives its side chats.

## Split view

Watch one agent while steering another. Right-click a thread and choose **Open in
split**, Alt+click it, run **Split with...** from the command palette, or press
`Cmd/Ctrl+\` to pair the current thread with the most recent other one (press it
again to close). Each pane is a full chat; the focused pane has a subtle ring, and
find and shortcuts act on it. Click a pane to focus it, drag the divider to resize
(double-click to reset), and use the pane buttons to swap or close. Split needs a
window at least 1024px wide and falls back to a single chat below that; opening any
thread outside the pair returns to one chat.
