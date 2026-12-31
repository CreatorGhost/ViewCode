# Source control

ViewCode integrates with GitHub, GitLab, Forgejo, Gitea, Bitbucket, Azure DevOps, GitCafe, Cursor Origin, Linear, and Jira Cloud to clone/publish repos, review and merge pull requests, manage issues, and watch CI.

## Connect an account

Install Git and authenticate on the machine running your ViewCode server (for remote environments, do this on the remote machine), then click **Rescan** in **Settings → Source control & issues**.

| Host                | Setup                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GitHub**          | 1) Save a token in **Settings → Source control & issues → GitHub**, 2) set `GH_TOKEN` (`GH_ENTERPRISE_TOKEN` + `GH_HOST` for Enterprise), or 3) sign in with [GitHub CLI](https://cli.github.com/) 2.81.0+ (`gh auth login`; use `--hostname` for Enterprise). Pick accounts or disable hosts in Settings when multiple `gh` logins exist.                                                                                |
| **GitLab**          | Install [GitLab CLI](https://gitlab.com/gitlab-org/cli) and run `glab auth login`.                                                                                                                                                                                                                                                                                                                                        |
| **Forgejo / Gitea** | Install [`fj`](https://codeberg.org/forgejo-contrib/forgejo-cli) (`fj --host https://your-server auth add-token`) or [`gt`](https://gitea.com/gitea/cli) 2.0+ (`gt auth login --host https://your-server`; it replaces the archived `tea`, so sign in again). Prefers `fj`, falls back to `gt` (use `gt` for subpath-hosted servers). Use full URLs when multiple servers exist.                                          |
| **Bitbucket**       | Save a repo/project/workspace **Access token** or **Atlassian email + API token** (see [Bitbucket tokens](#bitbucket-tokens) for what access each token needs) in **Settings → Source control & issues → Bitbucket**, or set `T3CODE_BITBUCKET_ACCESS_TOKEN` / `T3CODE_BITBUCKET_EMAIL` + `T3CODE_BITBUCKET_API_TOKEN` in the server env (or [`service.env`](./background-service.md#configure-the-service-environment)). |
| **Azure DevOps**    | Install [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/), run `az extension add --name azure-devops`, then `az login`.                                                                                                                                                                                                                                                                                           |
| **GitCafe**         | Save a token in Settings, set `CAFE_TOKEN` (+ `CAFE_HOST`), or install `@gitcafe/cli` and run `cafe auth login --host https://git.cafe/api`. Line comments are not yet supported; stack merges/updates are native.                                                                                                                                                                                                        |
| **Cursor Origin**   | Install [Origin CLI](https://cursor.com/docs/origin/cli) and run `origin auth login` (`origin auth setup-git` if push prompts for credentials). Uses private HTTPS repos; GitHub-mirrored PRs stay on GitHub.                                                                                                                                                                                                             |
| **TanStack Source** | Save a token in Settings, set `SRC_TOKEN`, or run `src auth login --web`. Supports live CI logs, private PRs on public repos, and issues.                                                                                                                                                                                                                                                                                 |

### Bitbucket tokens

- **Access token**: Create it in the settings of the repository, project, or workspace it should reach. It reaches nothing else. Give it read and write access to repositories and pull requests. A read-only token can show pull requests but cannot open, comment on, or merge them. To publish new repositories, use a workspace access token and also give it the `repository:admin` scope. A repository or project access token cannot publish.
- **Atlassian email + API token**: The token reaches every repository your Atlassian account can. Click **Create an API token** under the API token field. It opens Atlassian's token page with the Bitbucket app, every scope ViewCode uses, and a 30-day expiry already selected. You can change the expiry before you create the token. The scopes are `read:user`, `read:workspace`, `read:repository`, `write:repository`, `admin:repository`, `read:pullrequest`, and `write:pullrequest` (each ending in `:bitbucket`). `admin:repository` is only needed to publish new repositories. Use the same scopes for a token you set in the server env. A saved access token wins over the API token, so clear the **Access token** field when you switch to an API token.

### GitHub accounts

ViewCode talks to GitHub's API directly and only needs a token. Any of these works, in this
order of precedence:

1. A token saved in **Settings → Source Control → GitHub**. It is kept in the server's secret
   store, and works without the GitHub CLI.
2. `GH_TOKEN` (`GH_ENTERPRISE_TOKEN` with `GH_HOST` for GitHub Enterprise Server) in the
   server's environment.
3. [GitHub CLI](https://cli.github.com/) 2.81.0 or newer, signed in with `gh auth login`.

If `gh` is signed in to several accounts or hosts, expand **GitHub** in the same place to pick
the account each host uses or turn a host off. A saved token or `GH_TOKEN` takes precedence
over that choice; a host turned off stays off either way.

For GitHub Enterprise, sign in with `gh auth login --hostname YOUR_HOST`. ViewCode treats a
custom server name as GitHub once it has a credential for that host.

For GitHub Enterprise Server, also run `gh auth login --hostname <your-server>`. ViewCode uses that
sign-in to recognize servers whose host name does not contain `github`.

If you work for several organizations with separate GitHub accounts, sign in to each with
`gh auth login`. ViewCode starts with the active account (`gh auth status`) and, for a repository
that account can't see, uses whichever of your other signed-in accounts can, without switching the
active account in your terminals. Pull requests show which account each project is read with. A
newly granted access or a sign-out is picked up within about ten minutes.

`git push` and clone don't follow this: they use Git's own credentials, and the helper
`gh auth setup-git` installs always pushes as the active account. Give each organization's remotes a
credential its account can push with, such as an SSH key per account chosen by a host alias
(`git@github-acme:acme/app.git` with a `Host github-acme` entry in `~/.ssh/config`).

### Several GitHub accounts

Update all clients first. On web or desktop select a `gh` account per owner in **Source control & issues → GitHub** or per repository in project **Source control**. Saved tokens and `GH_TOKEN` override these choices. Otherwise T3 tries repository, owner, host, then active `gh` login.

Restart agent sessions after switching and verify the account before writing. Explicit provider credentials, external OpenCode, Grok Build, Copilot and Enterprise Server can use different logins. See [Copilot](./providers-copilot.md).

### Bitbucket Data Center

For version 8+, save the server's web URL including any subpath and a repository-write token from **Manage account → HTTP access tokens**. Use `PROJECT/repository` or `~user/repository`. Creating repositories needs project admin access.

### Azure DevOps sign-in

On a headless or remote server you can sign in with a personal access token instead, using
`az devops login` or the `AZURE_DEVOPS_EXT_PAT` environment variable. Settings → Source Control
then shows Azure DevOps as unverified rather than signed in, because only `az login` can be checked
without a repository; pull requests still work.

Only Azure DevOps Services (`dev.azure.com` and `*.visualstudio.com`) is supported. The Azure CLI
does not work with Azure DevOps Server (on-premises, formerly TFS), so pull requests on those
servers are not available.

> Note: Git `push` and `clone` still require Git SSH/HTTPS credentials on the server, separate from API tokens.

> Note: With several `gt` servers and no `fj` login, `owner/repo` and newly published repositories go to `gt`'s default server (`gt config set default_host https://your-server`). With several `gt` accounts on one server, pick one with `gt auth switch <user> --host https://your-server`. If an SSH remote uses a different host name than the server's web address, run `gt config set ssh_host <ssh-host> --host https://your-server`.

## Show Git actions

On web and desktop enable **Settings → Appearance → Thread details → Git actions**. Canceling a push leaves completed commits and any accepted push in place.

## Start, clone, or publish a project

- **New project**: Run **New project** from the command palette (`Cmd/Ctrl+K`) or **Add Project** to initialize a new Git repo in `~/.viewcode/projects/<slug>` (the `projects` folder of your ViewCode home) with a README, icon, and first commit (optionally creating a private GitHub repo).
- **Clone**: Use **Add Project** to pick a host (enable non-GitHub hosts in **Settings → Source control & issues**) or paste a Git URL or web page URL. Cloning runs in the background so you can draft your first prompt immediately; falls back to HTTPS if SSH auth fails, and to SSH if GitHub HTTPS auth fails. Enable **Clone into host folders** (**Settings → Threads**, or **Source control** on mobile) for `ghq`-style `<host>/<owner>/<repo>` paths.
- **Publish**: For a local repo without a remote, **Publish Repository** creates the remote, adds `origin`, and pushes commits.

## Review turn changes

A turn's diff shows only that turn's own edits, commits, and conflict fixes—excluding unrelated files brought in by a pull, merge, or rebase. Use the branch comparison to view everything changed against your base branch.

- **Commits view** (web/desktop): Switch the Diff pane source picker to **Commits** to inspect the latest 100 local commits one by one.
- **Commit links**: Links to local commits open in the Diff pane (follows **Settings → Diffs → Open pull requests in ViewCode**; `Cmd/Ctrl+Click` opens in browser).
- **Multi-repo projects**: Use the repository picker in the Diff pane and expand per-repo rows in thread details. See [Projects with several repositories](./multi-repo-projects.md).

## Create, review, and merge pull requests

Use a thread's Git actions, or **Create PR** above the composer, to commit, push, and create a
pull request. ViewCode can generate commit messages, review titles, and descriptions from your
changes. The size of your branch's changes sits beside it; select it to open the diff.

The thread's pull request then shows as a card in the chat, at the point where the thread got it,
with its state beside the composer and a short version at the top of the Review panel. The card
follows the pull request as it changes: your branch's commits against the base's commits since you
branched, which base commits conflict with yours (hover the conflict count to see the clashing
lines, or tap it on the phone), each check as it finishes, and what the agent is doing while it works on the pull request.

Once a pull request is merged or closed, its card folds to one line and the composer chip goes
away. A thread that opens several pull requests shows a card for each, and only the newest open
one stays expanded. Use the chevron on a card to fold or unfold it; ViewCode remembers your choice
for that pull request.

**Resolve conflicts** asks the thread's agent to merge the base in, fix the conflicts, and push;
the card counts the conflicts down as it fixes them. **Merge** merges it on the host. Drafts and
pull requests with failing checks do not offer Merge.

The card reads commits and conflicts from the thread's checkout, against the base as the checkout
last fetched it. Conflict details need Git 2.38 or later; with an older Git the card only says that
the pull request conflicts.

The mobile app shows the same cards in the chat, without the commit map: the pull request's state,
its checks, conflicts, **Resolve conflicts** and **Merge** (after a confirmation). Merge uses the
project's default merge method, else the one you last chose on the phone, else squash, whichever
the repository allows. Folding on the phone lasts until the app restarts.

- **Create**: Commit, push, and open PRs from a thread's Git actions. Configure AI-generated commit/PR writing style in **Settings → Source control & issues → Commits & pull requests** (**Repository conventions** or **Custom instructions**).
- **Review**: Open **Pull requests** to inspect diffs, comments, checks, commits, and request reviewers. Draft line comments stay local until submitted. If new commits are pushed while you review, click **Load new commits** before merging or submitting.
- **Saved views**: Save and update filter/sort setups under **Views → Save current view** (stored per device).
- **Mark files viewed**: Check off files in the **Code** tab to collapse them (reopens as **Changed** on new pushes). Syncs natively with GitHub; stored on your ViewCode server for other hosts.
- **Mobile**: Open **Pull requests** across environments (cached lists, details, guides, and diffs stay readable offline). Tap **Work on PR** to start a worktree thread on the PR's branch.
- **Quick actions & options**:
  - Enable **Remove agent credits when merging** in **Settings → Source control & issues** to strip recognized agent co-author/generated-by trailers on GitHub merge/squash commits (keeps human co-authors).
  - Hold `Shift` in the GitHub PR list (web/desktop) to drag-close multiple PRs (`Esc` cancels).
  - GitHub, GitLab, and Azure DevOps support auto-merge; GitHub also supports approving fork workflows and opening revert PRs.
  - Azure DevOps comments must be edited on the host site; Bitbucket cannot reopen declined PRs.

### Review guides (beta)

Turn on **Settings → Source control & issues → Review guides** to add a **Guide** tab to pull requests. Click **Write guide** to have Claude or Codex read the PR in a temporary read-only checkout and produce an ordered tour of the change (highlighting **Look closely** spots and grouping mechanical changes at the end).

- Customize emphasis/ordering via **Review guide instructions** in **Settings → Source control & issues** (project-overridable).
- On web, select lines in any stop to add review comments or ask an agent about that stop.
- Agents can also generate guides for multiple PRs when asked. Choose **Rewrite guide** from the PR's **⋯** menu after new pushes.

For a fork, a checkout whose `upstream` remote is on the same host as `origin`, the list shows the
fork's own pull requests and, under a separate heading marked upstream, the upstream repository's.
A repository the list cannot read is named above the list with the reason, such as no signed-in
account being able to see it or an SSH host alias that could not be resolved.

On mobile, **Pull requests** lists reviews across your connected environments. Open a review
to read its description, activity, commits, and changed files. Line comments stay as drafts
until you submit the review. **Work on PR** opens a chat with the review attached; sending
the first message prepares a worktree from the review's branch.

### Pull request sharing across environments

Disabled by default. In **Settings → Environments → Pull request sharing** (**Pull request routing** on mobile), opt in trusted environments to **Read PRs** or **Read and act** so review reads/actions can route through another connected environment signed into the same account on the same host (credentials never leave their machines). Enable on both source and target environments; only grant **Read and act** to environments you control.

## Linked pull requests and watching

Threads can link multiple PRs (even across repos on the same host). Creating a PR via Git actions, `gh pr create`, `glab mr create`, or an agent's `link_pull_request` links it automatically; manage links from **Linked items** or the command palette.
For a custom review URL, give the agent the full URL, repository path, and numeric review ID.
Without a supported hosting integration, the link is saved but its status cannot be tracked.

- **Agent PR tools**: Agents can read, open, update, comment on, and merge PRs in the thread's repo using your configured sign-in (refusing merges if the head moved since last read).
- **Watch / babysit a PR**: Ask an agent to watch or babysit a PR (or toggle it in **Linked items** / click the eye icon in thread details). The server polls every 2 minutes and wakes the agent on failed checks, passed required checks, new comments/reviews from others, conflicts, merge-queue drops, or merge/close.
  - Watched threads stay in the **Working** section while checks run (or until merge/close if the agent is waiting to act) and never auto-settle.
  - Watching stops automatically on merge/close, Stop, settle/archive, 10 comment-only wakes in a row, or 8 consecutive read failures. Subagents cannot watch PRs—the parent thread watches instead.

Use **Link this PR** in a branch-detected badge's tooltip to keep it with the thread. From a review
on the Pull Requests page, **Link to thread** lets you search for an active thread. The review header
also lists the threads that link to it, including archived threads, so you can return to their context.

Thread badges show a stack's layer count or the current review number with a count of additional
links. Clicking a badge with more than one review opens the **Linked pull requests** panel. On
mobile, the Git overview lists linked reviews and their stacks; tap a review to open it. On Android
it opens in the app, with its checks, conflicts, reviewers and description, and an open review you
may merge has a merge button (choose squash, merge or rebase from its arrow). On iPhone it opens on
the host. Linking and unlinking are available in the web and desktop clients.

The **Linked pull requests** panel lists every review and groups stacks. Unlink a review from its
row menu. An unlinked stack layer stays out of later syncs. Open linked reviews refresh on the server;
closed reviews refresh periodically so reopening one on the host is detected. Merged reviews refresh
when requested. A settled thread's reviews stop refreshing until you unsettle it. With **Auto-settle merged threads** enabled, a thread can settle after every linked
review is terminal. An open or unsynced link keeps it active.

Cross-repository links use a project on the same host. Azure DevOps reviews require a project checked
out from the matching organization and repository.

## Review with an agent

Choose **Review with agent...** in a pull request's actions menu to have an agent review it. Pick
**Quick** (one pass) or **Deep** (several agents, security included, that check each other's
findings), then the model and, optionally, what to focus on. When you only want vulnerabilities
hunted, **Security audit** beside **Start review** runs that instead. Deep reviews and security
audits run several agents and use more of your plan; they can take 10 to 20 minutes. Started from
a chat (its **Review** panel, or the pull request panel beside it), the reviewer is one of that
chat's agents: you stay in the chat, which shows the review as one block with its time, its current
step and the agents it started, and **Show findings** opens the panel. Started from the pull request
page, it runs in a thread of its own linked to the pull request, and the page's **Review** tab shows
it. It runs with your default permissions for new threads, reads the change without touching your
checkout, and posts nothing to the host unless you ask. On Android the pull request screen's header
also has a review button, which uses your default model and runs the review as the agent of the
chat you opened the screen from; the screen stays open, says the review is under way, and links to
its findings. Agents can start a review with the `review_pull_request`
tool, and review a thread's own changes with `review_local_changes`; either review runs as the
asking agent's child and changes nothing.

The **Review** panel beside a chat (web and desktop) shows the change at once, while the review
works, with how long it has run and what it is doing. Findings appear on the diff as the reviewer
verifies them, marked **Still reviewing** until its last set arrives. Every review block opens with
what it reviewed, the pull request's number and title or this chat's changes, under a label saying
what the block is: **Reviewing now**, **Latest review**, or **Earlier review** while a newer review
runs and its own findings have not arrived. An earlier review folds to that row; click it to open
its findings, and again to fold them. The issues are listed
first, grouped by severity and naming only the file (the full path shows on hover); the panel goes
to the first one, and a row or the arrows go to the next, with each finding under the lines it is
about (findings without a place in the diff are listed under **General**). Files
without findings stay folded; **Show all files** opens them. A review that fails says why, with
**Try again** to start it again as it was asked; one that ends without findings says so, with
**Try again** too, and a running review has **Stop**. **Fix with agent** sends your chat a message
asking it to verify and fix the finding, with its lines attached: at once, or when the chat's
current step ends if it is working. **Fix all** does the same for every open finding, letting you
untick some first when there are several. The agent says which it fixed and which it skipped;
**Sent to …** on a finding shows that message. Seen from the reviewer itself, or from the pull
request page, the message goes to the chat the review was started from, else the chat working on
the pull request; with no chat at all, a new chat opens on the branch with the request ready to
send. **Dismiss** hides a finding until you show dismissed ones again, and like **Sent to …** it
stays on the finding when the review's next findings arrive. While the review works, **Post all**
waits for its final findings; a single comment can be posted at any time. To review from the panel, pick the depth, model and
focus in its empty state, or under **Find issues** for a new review. In a chat with no pull request
it reviews the chat's own changes, as does **Review my changes** in the command palette: under
**What to review**, **Ask when unsure** reads the uncommitted changes (or the branch when everything is
committed), **Uncommitted** only those, **Branch** the branch against a base you can change, and
**Commit** one commit picked from the latest ones or pasted.

With findings showing, **Find issues** can re-review them: **Changes since** reads just what was
pushed since and reports how many earlier findings were fixed and how many are still open. A
review of local changes reads the whole change again but still reports them. Thumbs up and down
rate a finding (click again to take the rating back); ratings follow you to every device, and
later reviews of the project lean away from the kinds of findings you turned down.

A fix is an ordinary message in your chat, so **Edit from here** can rewind its conversation.
Sessions started with **Fix with agent** offer **Undo review fixes** on their first message.
It restores the conversation and files only when the session owns an exclusive worktree and
its provider supports rollback. Root checkouts and worktrees shared with another thread,
including idle or archived threads, cannot use this action. The dialog explains this
restriction; review and revert those file changes manually with Git. Starting a fix session
keeps its existing checkout and pull-request branch routing, so it does not automatically
create an exclusive worktree.

In the mobile app, agent review sits at the top of a chat's **Review changes** (from the chat's Git
menu, the Git sheet or the command palette). **Find issues** reviews what the diff on screen is
about: the uncommitted changes while there are any, otherwise the chat's pull request, or its
branch against the base. The line under it says what it will read. The depth menu beside it picks
**Quick**, **Deep** or **Security** (the phone remembers your pick) and, under **What to review**,
the pull request, the current changes, the branch, or **A commit…** from the latest ones (search,
or paste a SHA). The model starts as the chat's own; tap it to pick another for this review. The
review runs as one of the chat's agents, and its findings screen opens at once and fills in as the
reviewer verifies findings. Back in the chat, the review is one agent row (**Deep review ·
Reviewing**) that opens its findings, and **Review changes** says where the latest review stands.

The findings screen shows, while the review runs, how long it has run and its agents, with **View
agent** and **Stop**; a review that failed says why, with **Try again**, and one that ended early
keeps the findings it sent. Then come the verdict, merge confidence and review effort, and the
findings grouped by severity; tap a finding for its detail and suggested fix. The phone shows no
diff, so each finding names its file and line instead. **Fix with agent** sends the request into
the chat the review belongs to, now or when that chat's current step ends, and marks the finding
**Sent to …**. **Fix all** sends a single finding the same way and lists several first so you can
leave some out. With no chat at all, a new chat opens with the request ready to send. For somebody
else's pull request, **Post comment**, **Post all** and **Post selected** (tick the findings first)
open a sheet where you choose what to submit the review as and write its overall comment before
posting; **Post all** waits for the review to finish. **Dismiss** hides a finding until you show
dismissed ones, and the thumbs tell later reviews of the project which findings helped.

For a review of somebody else's pull request the findings are review comments instead: **Post
comment** posts one, and **Post all** or **Post selected** posts several as one review, each time
after you choose what to submit it as and write its overall comment. Posted findings link to the
pull request. On GitHub they are posted on the commit the agent reviewed, so if the pull request
changed since, GitHub may show them as outdated; posting warns you when it has. You can also ask
in the chat, for example "post the blockers": the agent posts only when your own latest message
asks, never on its own or for another agent, and as a plain comment unless you say to approve or
request changes. To have the agent write them the way you do, describe your style under **Your
review style** in the GitHub entry of **Settings → Source control** (one per account; with several signed in, pick the account above it first).

On GitHub you can also let it learn from your own reviews: **Learn from my reviews** in the same
place reads up to 40 of your recent review comments and review texts from the past year, as that
account, and the agent imitates how you write them (tone, length, how you mark nits and blockers,
whether you ask or tell), not what they say. Empty, approval-only and bot-like comments are
skipped, and only repositories the account can see count. The card shows how many it learned from
and when, with a few examples; **Learn again** refreshes them and **Forget** deletes them. They stay
on the server you are connected to and reach only the reviewing agent. Your written style wins
where the two disagree. Other hosts do not offer this.

## Review skill

ViewCode learns how each project is reviewed. The first time you open a project, an agent reads
how its pull requests were reviewed and what had to be fixed after merging, and writes down what
to look for: the project's review skill. Every agent review of that project uses it, and a
finding that came from a lesson says so, with the pull requests that showed it.

The skill is yours, not the repository's. Rating findings shapes it: after a thumbs-down, say why
in one tap, and later reviews are told. A learned lesson you turn down three times without ever
finding it helpful is switched off.

In **Settings → Project → Review skill** you can read the lessons, switch any off, add your own,
learn again or forget the skill. Learning runs an agent on your plan, once per project; turn off
**Learn new projects automatically** there to learn only when you ask.

## Mark files as viewed

Tick a file off in the **Code** tab once you have read it and it collapses; the toolbar keeps a
running count. A tick belongs to the pull request rather than to a commit, so scoping the tab to a
single commit keeps them. A file pushed to after you cleared it comes back marked **Changed**.

On GitHub these are GitHub's own viewed marks, so a review carries between ViewCode and github.com
in either direction. Forgejo, GitLab, Bitbucket, and Azure DevOps expose no record ViewCode can read, so the
server you are connected to keeps them instead: they follow you across the apps connected to that
server, but the host's own site will not show them, and the count reads **viewed in ViewCode**.

On mobile, open a changed file and mark it viewed from its header. Viewed files collapse,
and their marks follow the same rules as on web and desktop.

## GitHub stacks

The Pull requests page displays stack layer positions and navigation:

- **Merge stack**: Merges the selected PR and every open layer below it together, respecting branch rules and merge queues.
- **Rebase stack**: Updates remote branches bottom-to-top without modifying your local checkout (may rewrite history and restart checks).

## Issues

Open **Issues** from the sidebar utility row or **Open issues** in the command palette to browse, filter, search, save views, comment, edit, and transition issues across GitHub, GitLab, Azure DevOps, Forgejo, Linear, and Jira Cloud.

- **Linear**: Connect an API key in **Settings → Source control & issues** and bind one or more teams per project (supports multiple Linear accounts). Agents file new issues in the first bound team unless another is named. An issue linked by its full URL needs no binding: any thread, No project threads included, can open and change an issue from a connected workspace, as far as your Linear account allows.
- **Jira Cloud**: Connect your site (`yourteam.atlassian.net`), account email, and an [API token](https://id.atlassian.com/manage-profile/security/api-tokens) in **Settings → Source control & issues**, then bind Jira projects (supports multiple Jira sites and accounts). Issues move along their workflow's transitions; reactions and linked pull requests are not available, and new issues are filed as a Task. On a Jira Service Management issue, a comment is an **Internal note** the customer never sees unless you switch it to **Reply to customer** before sending.
- **Link to threads**: Click **Link to this thread** on an issue beside a thread (or let agents call `link_issue`) to track it in **Linked items**.
- Remote issue writes require the `source-control:write` scope.

## Troubleshooting

- **Not authenticated**: Run the host's CLI login on the server and click **Rescan** (for Bitbucket/tokens, verify Settings or server env vars).
- **GitHub verification fails**: Upgrade `gh` to 2.81.0+ or save a token in Settings.
- **Push fails**: Check Git SSH/HTTPS credentials separately from API auth.
- **Fork PR badge missing**: Set upstream with `git branch --set-upstream-to=<remote>/<branch>`.
