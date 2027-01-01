# Working with threads

Use a separate thread for each task. In the composer, open **Workspace** and choose **In a separate copy** (a Git worktree) when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so ViewCode blocks branch switches while one is running.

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
**Settings**, **Pull Requests** (when the environment supports them), **Connect device**, and
the ViewCode mark: click it to go Home, hover it for the version. To print the version under
the mark, choose **Version pill** in **Settings → Appearance**. On a phone these stay in the
sidebar sheet.

Once you have opened a second thread, tabs appear above the chat. Click a tab to switch,
click its **x** or middle-click to close it. Tabs are remembered per environment. Hold
`Ctrl` and press `Tab` (`Shift+Tab` to go back) in the desktop app for a list of recent threads; release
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

Enabled by default (**Settings → General → Working section**, per device). Unpinned threads that are actively running—or waiting on subagents, watched PRs, or monitors—collapse into a **Working** section below Active, and return to the top of Active when they finish, fail, or need input. Threads in a group (beta) stay with their group in Active or Pinned.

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

### Thread groups (beta)

Enable **Settings → Labs → Thread groups** for each machine. The setting belongs to the machine, so web, desktop, and mobile all follow it. A group keeps threads with a shared goal together in the sidebar. Its threads can be in different projects and on different machines.

**Add to group** and **Move to group** hide a group once all its threads are settled. Reopen a thread to list the group again. Typing a listed group's name joins it. Typing a settled group's name creates a separate group.

- **Add threads** (web/desktop): Open a thread's sidebar menu and choose **Add to group…**. When the menu has more organize actions, it is under **Organize**. In the dialog, pick a group, or type a name and click **Create group**. **Remove from group** takes a thread out.
- **Add threads** (mobile): Long press a thread and open **More** (iOS) or **More → Organize** (Android). **Add to group** lists the groups to join and **New group…**, which asks for a name. When there is no group to join, **Add to group…** asks for a name right away. For a thread already in a group, **More → Group** (iOS) lists the other groups, **New group…**, and **Remove from group**; on Android, **Move to group** and **Remove from group** show.
- **Add several threads** (web/desktop): Select the threads and right-click one of them. Choose **Add to group**, then pick a group or **New group…**. When there is no group to join, **Add to group…** opens the same dialog. In both menus, **Add** becomes **Move** when the thread, or any selected thread, is already in a group.
- **Start a thread in a group** (web/desktop): Choose **New thread in group** in the group's **⋯** menu. It opens a draft that joins the group when you send it. When the group's threads are in more than one project or on more than one machine, pick where the thread starts. The draft is separate from the project's normal new-thread draft.
- **Drag** (web/desktop): In **Pinned** and **Active**, drop a thread on a group's heading or between its threads to add it. Drag a thread out of the group to remove it. Drag the heading to move the whole group. In **Active**, groups list above ungrouped threads.
- **Threads an agent starts**: When a thread starts another thread, the new thread joins its group. If the first thread has no group, both join a new group named after it. This also applies to a thread started on a linked machine when both machines have the setting on. A fork joins the group of the thread you forked, and a thread with no group joins a new group with its first fork. Subagents, side chats, delegated tasks, and workflow steps do not join groups, and a thread one of them starts gets no new group. A thread you take out of a group stays out. If you take the first thread out, the next thread it starts joins a new group with it.
- **Ask an agent**: Agents can read each thread's group and add or remove threads, on this machine and on linked machines. Ask one to organize your threads, or schedule a task that keeps them organized. Agents can also choose an icon for a group.
- **What each row shows**: On web and desktop, grouped rows follow your sidebar row settings and show the provider icon without the model name. On mobile, rows show only the details that differ between the group's threads.
- **Collapse a group**: Click or tap its heading. Groups in **Snoozed** and **Settled** start collapsed. On web and desktop, a collapsed group shows its most urgent thread status in place of the count. Mobile shows a status dot. Working and waiting threads take priority over unread results. The thread you have open stays visible. Each device remembers which groups you opened or closed.
- **Act on the group on mobile**: Long press the group's heading or tap its **⋯** to rename the group or ungroup its threads.
- **Act on the group** (web/desktop): Right-click the group's heading or open its **⋯** menu. It ungroups the group's threads, or opens **Edit group** to change its name and icon. Pin, settle, reopen, snooze, and wake act on the threads under that heading. **Unpin group** in **Pinned** unpins every pinned thread in the group, also threads in other projects and snoozed threads. Snoozed threads stay snoozed. A group with threads in more than one section has a heading in each. Each thread still has its own menu and hover controls. **Settled** lists a large group one page at a time: a count such as **10+** means more of the group's settled threads are below **Show more**.
- **Order**: A group stays in place while its threads run, ask for input, or finish, also with the **Working** section on. The first thread in the group lists first, and new threads join below the others. Snoozed and settled threads stay in their sections.
- **Snoozed groups**: A thread you add to a group whose open threads on that machine are all snoozed is snoozed with them, until the latest wake time set when it joins. Settled and archived threads do not count, and a thread that waits on you stays awake.

While the setting is off for a machine, its threads list as normal threads on every device, and its agents cannot see or change groups. The threads keep their groups, which show again when you turn the setting on. A group with threads on several machines shows only the threads from machines that have it on.

Mobile cannot start a thread in a group, drag threads, add several selected threads to a group, or pin, settle, or snooze a whole group; use web or desktop for those. Threads on a machine with an older server cannot join a group until you update it. Rename and ungroup do not reach archived threads, or older settled threads this device has not loaded.

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web, desktop, or mobile (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed and Settled stay below. In this mode, the Working section and active thread reordering are disabled (dragging a thread onto the composer on web/desktop still works). On web and desktop, drop a thread on another project's folder to open **Move to project…** with that project chosen.

On web and desktop, set **Settings → General → Project order** to **Manual**, then drag a project heading onto another heading to move the folder and its threads. Pinned projects stay above unpinned projects.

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

- **Automatic settlement** runs even while your apps are closed. By default, the server settles a thread after 7 days of inactivity or when [its PR](#link-a-pull-request) merges or closes. Active work, pending questions or approvals, and background work the agent is waiting for block automatic settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**.
- **Per-thread override**: Click the thread's title above the chat → **Auto-settle behavior → Never** to exempt a single thread.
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

Child agents fold under their lead thread, which shows their total (**↳ N**). In front of
it, an amber mark counts the agents that need you; when none does, a spinner counts those
still working. Hover the thread for the full breakdown. Agents open while you are in that
thread or one of its agents, and when an agent needs your approval or input; moving to another
thread folds them again. Click the total to open or close them yourself.

A thread that runs on another computer shows that computer's icon, in **Inbox** and
**Projects** alike; hover the thread to see its name. No thread shows the icon while every
thread in view runs on one computer. An open thread lists its agents under **Working**, **Needs you**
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

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it.

Merging or closing a PR can settle the thread if you opened it there, checked it out there, or linked it yourself. This also applies to other PRs in the same stack. If the agent links an unrelated PR, you can track its status without its merge or closure settling the thread. While any linked PR is open, merging or closing another PR cannot settle the thread.

## Find and reference work

To search one project, hover its folder in the sidebar and choose the search icon. Typing
narrows that project's threads, including settled threads and child agents, by title, pull
request, or message text, and opens the Settled row when a match is inside it. Press `Escape`
or the close button to clear the search. The search field at the top of the sidebar still
searches every project, settled threads included, and the shortcut at its end opens the
command palette.

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy link** in the thread menu (or **Copy thread** on mobile) to force a thread link, or **Copy other → Thread ID** for scripts and the `t3` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**).
- **Subagents**: Follow delegated work in the conversation or tap the agent count beside the collapsed work duration on mobile. On web and desktop, you can also use **Lineage** or the right panel's **Subagents** tab. With proactive panels enabled, the tab opens automatically when a new subagent starts. After you dismiss it, it stays closed until another subagent starts or you reopen it. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only. Message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Show or hide thread details** (web/desktop): Use the thread details button at the top right of the chat, <kbd>Mod</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>, or **Toggle thread details** in the command palette. The docked panel is one choice for the whole app: hide it in one chat and it stays hidden in every chat, also after a restart, until you show it again. In a wide window the details dock at the right edge beside the chat; when the window is too narrow, or another side panel leaves no room, they open as a popup instead, which opens and closes per use. To always get the popup, set **Settings → Appearance → Open thread details as** to **Popup**. The first time the details dock, ViewCode turns on context window, usage limits and machine load if you had none of them on.
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show/hide rows.

## Resume after a usage limit

On web and desktop the notice above the composer gives two ways out. **Continue with _account_** moves the chat to your other account of that provider with the most usage left; your next message runs there. The arrow beside it lists the rest, and with no other account the button is **Add another account**. **Wait until _time_** resumes the thread when the limit resets (**Resume at reset** on mobile).

You can also choose **Resume** in an empty composer after reset, or **Snooze until reset** when the provider gives a reset time. Set defaults in **Settings → Threads**. Choose **Cancel auto-resume** to stop retries.

- **Delegated work** can wait up to five minutes for a known quota reset. For longer waits, the parent receives the limit and reset time. Settling or archiving the parent prevents automatic retries of its local subagents. A **Resume at reset** choice on the child still applies. Cancel a task you’ve replaced so it stays stopped.
- **Workflow steps** follow the workflow’s retry policy. You can still choose **Resume at reset** on a specific step.

ViewCode also continues a limited thread by itself; see [Resume after a limit resets](./usage.md#resume-after-a-limit-resets).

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

## Pop a thread out into its own window (beta)

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Then choose **Pop out into window** from the thread's title menu, its right-click menu in the sidebar, or the command palette. You can also bind a key to `thread.popout`. The thread opens in its own window, so you can keep it on another screen while you work in the main window.

- A pop-out shows one thread with its thread details, terminal, and right panel. Files, diffs, pull requests, and commands you open or run there stay in that window. It has no thread list.
- To bring a thread back, choose **Return to main window** from the pop-out's title menu, or **Bring back here** in the main window. Closing the pop-out also returns the thread, and leaves the main window where it is. A running turn and open terminals continue.
- When you follow a link to another thread from a pop-out, its own window comes forward if it has one. Otherwise, the thread opens in the main window. A quote takes you to the quoted text in the window that shows it.
- New threads, Settings, and the command palette open in the main window. The pop-out stays open.
- A browser tab that the desktop app hosts stays in the main window. Its tab in the pop-out offers **Return to main window to view browser**. Side chats and other threads opened as right-panel tabs show again when the thread returns.
- Pop-outs close with the main window.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Ask about a passage** (web/desktop): Select text in an assistant message and click **Ask in side chat**. A new side chat opens with the selection quoted in its composer. Nothing is sent until you send it, and the parent thread's draft stays as it is. The action shows once the thread's worktree is set up, and needs a server that supports side chats.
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
