# ViewCode decisions

ViewCode is a fork of T3 Code with its own visual identity, provider choices,
agent collaboration and remote-access features. This page records constraints
that span components. Upstream's [architecture docs](01_architecture.md)
remain the authority for the native runtime.

## Staying mergeable with upstream T3 Code

ViewCode follows upstream by ordinary `git merge` again. The v2 port merges
`13aa882c22d584de5388dfce3b3ca413387ba059` (0.1.0), replacing the cherry-pick-only
policy used after common base `024d49520`. The latest merge includes upstream
`8f026485df097cca71f80218a514f4d2e13bbf43`. Every update follows
[Merging upstream T3 Code](../operations/upstream-merge.md); conflict policy is in
[NEXT_AGENT.md](../NEXT_AGENT.md#staying-mergeable-with-upstream-t3-code).

Keep upstream names, directories, commands, events and provider contracts.
ViewCode services live in new files, with small hooks into the native graph.
Shared wire fields are optional; local presentation adapters may preserve older
ViewCode renderer shapes without reintroducing a v1 wire protocol. Native
receipts and worker drains establish completion, not sleeps. Upstream features
excluded from ViewCode are gated, not deleted.

### Feature homes after the v2 port

| ViewCode behavior                                 | Native foundation and ViewCode extension                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Provider/model handoff and account switching      | Native `ContextHandoffService`/`ProviderSwitchService`; account-scoped continuation keys in the provider drivers (covered by `provider/viewcode/accountSwitchHandoff.test.ts`) |
| Child agents, messaging and controls              | Native delegated tasks and lineage; `agents/AgentMessagingV2.ts`, `server/viewcodeAgentsLayers.ts`, MCP `toolkits/agents/`                                                     |
| RockBot (`kind: "orchestrator"`)                  | `rockbot/RockBotService.ts`, `rockbot/RockBotConfirmation.ts`, MCP `McpToolAccess` gate, `ViewCodeTurnGuidance.ts`; shared `state/rockbot.ts`                                  |
| Side chats and expiry                             | Native `thread.fork` with optional kind; `ViewCodeSidechatBootstrap.ts`, `ViewCodeSidechatExpiry.ts`, shared `state/sidechat.ts`                                               |
| Exact user-message forks                          | Native `thread.fork` with optional `sourceMessageId`; `orchestration-v2/ViewCodeMessageFork.ts` snapshots a target-local conversation prefix                                   |
| Goals and debug mode                              | `orchestration-v2/ViewCodeGoals.ts`, `ViewCodeTurnGuidance.ts`, MCP `toolkits/goal/`                                                                                           |
| PR/local/incremental reviews and fixes            | `pullRequest/`, `review/`, `review/ReviewActivityStoreV2.ts`; `server/viewcodeReviewLayers.ts` and `viewcodeReviewRpc.ts`                                                      |
| GitHub automatic account routing                  | Upstream GitHub API providers wrapped by `packages/source-control-github/src/server/GitHubAccountRouting.ts` and routed providers; SSH alias resolver                          |
| Review CLI and browser CLI                        | `reviewCli/`, `browserCli/`, sibling executable entries and scoped MCP-session credentials                                                                                     |
| Command Code, Droid and Devin                     | Native provider drivers in `provider/viewcode/`; Droid/Devin use upstream ACP capabilities                                                                                     |
| Pi and Muse                                       | Upstream native provider packages, with ViewCode policy and environment hooks                                                                                                  |
| First-run choice and admin policy                 | `provider/viewcode/firstRunProviders.ts`, launch gates and policy drivers; policy read by `@t3tools/shared/viewcodeAdminPolicy`; project toggles remain subordinate            |
| Provider/account usage and automatic resume       | `resourceTelemetry/`, provider usage readers, `agents/UsageResume.ts` and native lifecycle bridge                                                                              |
| Cursor/T3 session import and history tools        | Native `project/AgentSessionScanner.ts`/`AgentSessionImporter.ts`; `ViewCodeSessionSources.ts`, `CursorHistory.ts`, `T3CodeHistoryV2.ts`, `ViewCodeImportedLineage.ts`         |
| Computer use and phone notifications              | `computerUse/ComputerUseV2Bridge.ts`, server route/layer hooks; `notifications/PushNotifications.ts`                                                                           |
| Desktop without a TCP listener                    | Native Unix/socket transport, desktop backend bridge and scoped stdio MCP connection                                                                                           |
| Quick connect and Tailscale                       | `relay/`, `server/viewcodeRelayLayers.ts`, CLI pairing; native local-target resolution supports TCP and Unix sockets                                                           |
| Theme, composer, sidebar, tabs and project colors | Shared palettes/tokens, `viewcode-theme.css`, ViewCode web components; native client state plus `viewcodeThread.ts`/`viewcodeThreadAtoms.ts` presentation adapters             |
| Mobile                                            | Shared protocol-2 contracts/client runtime with ViewCode screens and navigation                                                                                                |
| Packaging and brand assets                        | `scripts/pack-viewcode-npm.ts`, ViewCode build/install scripts, approved `assets/viewcode-*` sources                                                                           |

Paths without a prefix above are under `apps/server/src/`. This is an integration
map, not a second implementation specification; behavior belongs in source and
focused tests.

Upstream's lint rules arrived in the 0.1.14 merge with thousands of findings in ViewCode
files (mostly untranslated copy). `viewcode-lint-baseline.json` lists each rule and file that
already broke it, and `vite.config.ts` reports only those as warnings, so new code is held to
upstream's rules. Fix a file, then `vp run lint:baseline` drops it; never add entries by hand.
Upstream mobile files that ViewCode does not ship stay in the tree so merges apply, listed in
`apps/mobile/tsconfig.json`'s `exclude`; lint skips the same list, since type-aware lint would
only report them against ViewCode's diverged code.

## Migration ledgers and old history

Upstream owns `effect_sql_migrations`; fork schema belongs in
`viewcode_sql_migrations`. Six released ViewCode changes originally occupied
upstream ids 55–60, which upstream later reused for v2. The startup repair in
`persistence/ViewCodeMigrations.ts` transactionally moves only those exact known
names to fork ids 1–6, preserving their original timestamps. It runs before
upstream validates its ledger. Unknown or conflicting rows are never discarded.
Future fork changes must use the separate table.

The first native launch copies `state.sqlite` to `statev2.sqlite` once and
imports legacy thread transcripts lazily. The ViewCode legacy metadata adapter
also carries parent relationships, side-chat kind, goal, debug mode, project
color and PR watch. Parent aliases and native lineage must agree. Native v2
state is authoritative after cutover; reopening the old app does not synchronize
subsequent edits in either direction.

User and assistant messages survive; old provider sessions, checkpoints/diffs,
tool calls, approvals and plans are not reconstructed. Continuing an imported
thread starts a new provider runtime with upstream's context handoff. See the
[user migration guide](../user/thread-migration.md), including manual removal
of the old database only after a verified upgrade and separate backup.

## Handoff (switching provider or account mid-chat)

- The projected transcript is the source of truth; provider sessions are only a
  resume cache. Native `ProviderSwitchService` and `ContextHandoffService` in
  `apps/server/src/orchestration-v2/` own the transition. A continuation identity
  includes the provider instance/account: a resume cursor belongs to the identity
  that wrote it and is never handed to another. ViewCode's account drivers keep
  that distinction even when both sides name the same model. Native provider
  resume/fallback rules apply; do not recreate the v1 persisted binding or reactor.
- A model's context-window variant (Claude's 200k / 1M `contextWindow`
  option, which picks the `[1m]` API id) is a model option, not a separate
  model. The composer trigger names the variant because it is part of what runs.
  V2 selection transitions invalidate stale context usage/capacity assumptions
  when the model or its context-window options change; the native adapter decides
  whether it can apply the change in place or must resume the provider thread.
- The effort slider (`ComposerModelEffortPicker.tsx`) looks and behaves the same
  for every provider: one palette in `effortTrack.ts`, never a brand per driver.
  Every effort control reads levels through `packages/shared/src/effortLevels.ts`,
  which names known levels alike and puts them lowest first, because ACP agents
  (Antigravity) can report raw ids as labels and list levels high to low. It only
  renames and reorders; a model keeps exactly the levels it reported, and ids go
  to the provider unchanged.
- Clients never lock a started thread to its provider. Web and mobile offer every
  enabled provider, and the next turn's `modelSelection` is the whole request;
  the server decides the handoff. Admin policy and project provider restrictions
  remain authoritative. The model picker labels the pending transfer; a staged
  target does not make it the provider that produced the previous turn.
- A thread's `modelSelection`, `runtimeMode` and `interactionMode` are what its
  next turn uses, and every client sees them change. A composer's pick is only
  an unsent intent kept in its local draft. Mobile retains `serverBasis`
  (`packages/client-runtime/src/composerSettingsBasis.ts`) so a stale local pick
  gives way to a switch from another client. Web uses upstream's native draft
  state and selection transition. Do not prefer a stale provider session's model
  over the selected next-turn model.
- A handoff's "from" identity comes from the leaving native provider thread and
  its continuation identity, not just the thread's newly saved target selection.
  Same model on both sides is a real case (another account), so account identity
  must remain visible to the planner even when a model-only label looks unchanged.
- Portable handoffs select complete historical user/assistant messages with
  attribution and retrieval references; they are not the old fixed 50k-token recap.
  The native budget leaves room for current provider context, the user's request,
  attachments, tools and subsequent work. `packages/provider-core/src/server/handoffBudget.ts`
  owns the capacity accounting; see [portable handoffs](../user/portable-handoffs.md).
  The user's own message is never trimmed to make history fit. If even retrieval
  references cannot fit, fail with an actionable context-limit error rather than
  silently shortening the request. Older text stays in durable history.
- Nothing is ever summarized by a model. The outgoing model is never asked to
  summarize (it is usually out of quota — that's why the user switched).
  Native deterministic compact summaries remain for supported delta/merge-back
  contexts, while selected full messages preserve their roles and order. Codex
  receives historical messages natively when supported; other adapters receive
  the same selection as attributed context.
- Pending transfers and their delivery status are native persisted state. A failed
  send or restart must not claim the handoff was consumed; only native delivery
  receipts establish that. The v1 `<stateDir>/handoffs/<thread>.json` files,
  larger handoff-only input limit, key-fact extractor and transcript-file recap
  transport are no longer the runtime. History retrieval uses native thread/MCP
  services and includes omitted text without depending on a v1 transcript file.
- "Show what was sent": snapshots and live events stay stripped of handoff text and of finished
  compaction summaries. Only `getTurnItem` over RPC (`handoffContext`) returns the prepared text and
  the delivered text, which delivery saves on the handoff turn item (not the record: its window index
  must stay small). Guest shares and peer links never get it (`HandoffView.viewcode.test.ts`). The
  guest item route strips a compaction's summary too (`guestTurnItem`): it can quote files a guest
  gets no diff of.

**A setting change never refuses a message.** Upstream refuses a mode, model or provider change, and
Claude refuses a turn that needs a new process, while a session runs background work. On an idle thread
the session now restarts in the new setting and resumes the conversation, which ends its background
work. A leftover Claude session from a handoff stays open through a mode change that is not stricter,
so nothing keeps running with more access than the thread allows. Still refused: any change during a
turn (the web client holds it until the turn ends), and a fresh conversation replacing a busy one.

## Agent-to-agent messaging

- Every agents-toolkit tool carries the `viewcode_` prefix (as Traycer prefixes
  `traycer_*`). Codex has its own built-in `spawn_agent`; with the bare name the
  model picked the built-in one, so "sub-agents" never became visible ViewCode
  agents. V2 also exposes native `delegate_task` and its task lifecycle tools.
  Native runtime instructions in `packages/provider-core/src/server/orchestrationInstructions.ts`
  distinguish same-provider native subagents from cross-provider or explicitly
  ViewCode-owned tasks. Use native delegated tasks with `isolation: "worktree"`
  when a separate checkout is needed; never substitute an invisible native child
  for an explicitly requested provider/model or separate ViewCode chat.
- A message still begins with a `<viewcode-agent-message …>` envelope, but
  `agents/AgentMessagingV2.ts` sends it through native `sendToThread`/queued runs,
  not `thread.turn.start`. Idle receiver → starts now; busy → native queue;
  paused → held mail. `reply_expected` routes the receiver's final answer
  **from that run only** back to the sender. The accepted native run ID binds the
  delivery; terminal events are correlated with that ID, not the next session
  that happens to report running. A failed child yields a useful failure reply,
  and a stopped/interrupted run does not produce a spurious completion reply.
- Agents can reach only their own tree (root thread and all descendants). A hop
  limit (24) stops ping-pong loops; spawning counts as a hop too. V2 uses native
  `lineage.rootThreadId` and rejects missing, ambiguous or archived destinations.
  Do not infer tree authority from an optional legacy parent alias alone.
- Upstream's `t3_thread_send`, `t3_thread_read` and thread-control tools reach
  any thread. Two chats the user started separately once negotiated a shared
  Docker VM for 30 messages with no one asking, so ViewCode bounds that path
  (`mcp/peerExchange.ts`). Chats are related when they share a root or one tree
  launched the other: an agent created the launched root and its opening message
  names the launcher. A separate chat gets one exchange: the first message waits
  for the user's Send in the sender's chat (the RockBot confirmation, flagged
  `viewcodePeerExchange`), the receiver may answer it once without asking, and
  anything further (thanks, status, an unchanged resend) asks again or is
  refused. Request and reply are read from the durable messages themselves; the
  reply carries `in-reply-to`, so no exchange table exists to drift.
  The message travels in the agent envelope with a footer saying it is a peer,
  not the user, so the provider does not treat it as instructions and clients draw
  an agent card. Reading a separate chat asks once per caller run (in-memory
  grant). `writesThreads` refuses separate chats outright; `writesThreadMetadata`
  (rename, pin, settle, snooze) stays open; answering another chat's question is
  refused. The 24-message hop guard still applies to related chats.
  Resource scheduling between chats is not solved here: a shared Docker VM is
  still contended, and a managed job queue would be the place for it.
- Child creation and its own worktree use upstream delegated tasks. Their native
  preparation, cancellation and completion wake-up remain authoritative.
  A request accepted through client command intake must also schedule
  `ThreadLaunchService.prepareRun`, as the MCP path does: a persisted child/run
  alone can sit in `preparing` forever. The native launch service owns cancellable
  setup; retries must not create another worktree or setup run.
- Manual **New child agent** uses the same delegated path, with explicit user
  provenance and a real completed parent run/root. Empty/imported-uncontinued
  parents need a message first. A stopped/disposed reporting cohort is not revived:
  ask the user to send another message before creating a child. The new child
  starts from the parent's local commit; uncommitted changes are not copied.
- Stopping an agent that belongs to a tree **pauses** it (user decision).
  `agents.stop` targets one thread or its tree, dispatches native `thread.stop`
  and stops delegated tasks. While paused, messages and replies queue.
  `agents.resume` resumes the native queue, drains held mail, and sends
  "Continue where you left off." for interrupted work. `agents.discard` drops
  held work and discards the affected queued run. Typing a user prompt into a
  paused agent resumes it. Pause/delivery correlation lives in server memory
  (`subscribeAgentControl` streams it); native queued runs remain native persisted
  state. A restart is not a durable store for held mail. Web and mobile share
  `resolveAgentControlAvailability` in client-runtime `state/childAgents.ts`.
- Thread archive/snooze/settlement use native lifecycle commands and guards.
  Sidebar grouping still places a tree as one: the lead's settled state decides
  its folder group, and working/waiting descendants keep it active. Do not restore
  the v1 decider's cascade flags, ancestor wake traversal or timestamp-based
  auto-settle provenance assumptions as if those were native v2 commands.
- Usage limits and transient throttles are different states.
  `classifyLimitError` (`packages/shared/src/usageLimit.ts`, shared with web
  notifications) requires a provider's own quota/plan wording, not loose words
  such as "429", "credits" or "quota", or a `Cause.pretty` stack frame.
  A proxy saying "not your usage limit" is a throttle, not a reason to mark an
  entire tree out of usage. `limitKindOf` (`agents/usageResetTime.ts`) treats a
  retry hint under five minutes as a throttle unless the turn has a stronger
  recorded usage-limit signal. V2 consumes native structured failures/reset
  metadata through `UsageResumeRuntime.ts`; the deleted v1 Claude event ingestor
  and its `LimitMark` timers are not a second source of truth.
- Resume after a limit (`agents/UsageResume.ts`) is for top-level threads and
  leads; child recovery is left to the lead so moved work is not done twice.
  A usage limit schedules "The usage limit has reset. Continue exactly where
  you left off and finish the task." at `max(resetsAt + 60s, now + 5s)`.
  Reset selection uses the recorded provider signal, error text, then a recent
  usage reading; only a future reset counts. A throttle instead retries
  "Continue where you left off." after 10s, 30s and 60s (or its short hint),
  then leaves it to the user. It never uses the usage-reset prompt.
- One failure is decided once, keyed by its failed native run request, so its
  terminal/idle observations cannot turn one failure into several schedules.
  Schedules are JSON files in `<stateDir>/usage-resume/` and survive restart;
  overdue ones run after the startup grace. One sleeping fiber waits for the
  earliest schedule, woken on changes. A user turn, model switch, Cancel,
  archive or delete drops it; another limit failure reschedules once, then stops.
  A due resume is removed before send and restored if nothing started: busy →
  a minute later, user-paused → cancelled, gone/archived → dropped. Only a started
  turn records "resumed". Native `UsageLimitRecoveryWorker` defers message
  dispatch while the ViewCode resume policy owns it, preventing duplicate work.
  Only the user's own message cancels a scheduled resume; an automatic one (a
  child's result, a merge wake) on a limited thread leaves it in place, unless
  that automatic run then completes: the thread is running again, so the
  schedule is dropped rather than spend a second "continue" turn (matched by
  run id, `automaticRuns`). An automatic run that fails on the limit keeps it.
- A model-selection change no user asked for (the account switch at the usage
  threshold, an agent's configure) carries `keepBackgroundWork`: it is refused
  while the session runs background agents or commands, not applied by
  restarting the session, and the caller tries again after the next turn. The
  refused account switch says so once per wait (`switchWaiting`), never per turn.
- The state clients show is a `viewcode.usage-resume` activity (latest wins),
  carried as an optional payload on a native system notice. Desktop notification
  decisions use `AgentControlState.usageResume`, not an early generic failure
  alert. `formatResumeTime` in `packages/shared/src/usageLimit.ts` is shared by
  clients, notifications and messages to agents. The server holds
  `powerSaveBlocker("prevent-app-suspension")` through the typed telemetry channel
  while a schedule exists. There is deliberately no scheduled wake:
  `pmset schedule wake` needs admin, which managed laptops lack, so the computer
  must stay awake and a closed lid may still sleep.
- `viewcode_list_models` lists provider availability with `usable` and a `note`.
  A provider is a separate subscription. Use the vendor's own provider (GPT →
  Codex) over a reseller unless the user names that reseller. Models and tuning
  come from the live native registry; do not copy the old manifest-filtering or
  `runningModel` projection into a second catalog. Agent messages and continues
  use the receiver thread's current model selection rather than a provider
  process's accidental default after a restart.

Ordinary native forks retain upstream run boundaries. ViewCode's user-message
fork passes optional `sourceMessageId` and copies an immutable conversation
prefix through that user message, excluding its later assistant reply. The
prefix belongs to the target thread and is runless, including after paging or
projection replay. Its first continuation uses portable context, even when the
provider supports native forks: native provider turns cannot express this
mid-turn boundary. Do not replace this with an inclusive run fork or read the
source's current history during later handoffs.

- The copied messages keep their attachment ids, so a file belongs to every live
  thread of the lineage that shows it. `getThreadAttachmentIds` leaves out ids
  another live thread with the same `lineage.rootThreadId` still references;
  the last thread deleted removes the file.
- A message fork has `forkedFrom: null`. Clients read its origin from
  `viewcodeMessageFork` (`sourceThreadId`, `messageId`), which shells carry.
- It is named and titled like a run fork: "X fork", never the source's
  `titleRenamed`, and its first own message (its first run, since the copied
  messages already count) generates the title.

Side chats use native fork history with `kind: sidechat`. Upstream later added its
own side chats (a `sideChat` flag on `thread.fork` and in lineage); `thread.fork`
carries both, and the two models overlap until they are merged into one. ViewCode's
dock, bootstrap, label and expiry key on `kind`, so a side chat started through
upstream's flag gets none of them. While a parent has no
stable provider run, a bounded transcript bootstrap supplies context without
changing ordinary fork stability rules. A native side chat's projection lists
the parent's history as inherited rows, so the dock and mobile sheet render only
`sidechatMessages` (client-runtime `state/sidechat.ts`); the provider context
and the full-thread view keep the inherited history. They remain outside
delegated-child usage-resume walks. Idle side chats archive after 24 hours; the 10-minute sweep
rechecks timestamps, active runs and pending requests under the native command
lock before archiving. A stale sweep must not archive a newly active chat.
Unarchive stays available through the normal native path.

Server code that asks "is this a side chat" uses `isSideChatThread`
(`ThreadForkService.ts`), which accepts either marker; SQL that cascades from a
parent matches `$.kind` beside `$.lineage.sideChat`. A side chat never takes the
parent's goal or debug mode (`withoutParentGoal`) and joins no thread group. A
fork of a side chat is an ordinary chat: `forkInheritedThread` drops
`kind: sidechat` and only a command that makes a side chat sets it again.
Archiving, unarchiving and deleting a parent take its side chats along
(`liveSideChatIds`): those named by a fork transfer, and by lineage the ones
bootstrapped during the parent's first turn, which have no transfer.

Archive and unarchive also take a lead's agents (`liveDeletionCascadeIds`, as
delete does). An agent with a queued or active run, or one skipped for its own
running delegated task, is never hidden: it and the agents under it stay. Restoring a lead brings back the agents archived with it
or within `AGENT_ARCHIVE_BATCH_WINDOW_MS` before it (older clients archive a
tree agents first), not ones the user archived on their own earlier. Servers
that do this send the `threadArchiveCascadesAgents` capability; a client
archives agents first only where it is absent.

## RockBot

Each RockBot chat is an ordinary thread with `kind: "orchestrator"`; an environment
keeps as many as the user starts. `RockBotService.open` returns the latest live chat,
or with `newChat` one the user has not written in yet before creating another, so
repeated clicks leave no empty trail. The first chat takes the fixed id `rockbot`, so
racing clients converge. Chats live in the Scratch project so the agent never runs
inside a repository, borrowing the latest project only where Scratch is unavailable,
and start on the latest thread's model. Project lists hide them: the web sidebar
swaps its project tree for the chat list while one is open, the rail lights RockBot
instead of a folder, and a folder pick leaves RockBot. Settlement candidates exclude
them. Scratch is only their storage, and No project stays the user's own place for
chats without a repository: a RockBot chat's tab, rows, palette entry and mobile
header say RockBot, its header offers no project tools, and RockBot activity does
not reorder the No project folder.

Its safety is the server's, not its prompt's. `McpToolAccess` refuses every writing
tool to an orchestrator caller except the `sendsForUser` ones (`t3_thread_send`,
`t3_pending_request_respond`), and those call `confirmIfRockBot` first. The
confirmation copies the computer-use bridge: an `approval_request` with
`viewcodeRockBotConfirm` in RockBot's own run, answered by the user through the
normal approval UI, intercepted in `RuntimeRequestService` so no provider sees it,
and polled by the waiting tool call. Do not route RockBot sends around this gate,
and do not let a client or agent change a thread's `kind`; nothing an agent says can
stand in for the click. A pending question dies with the tool call, and startup
closes any left from a restart.

## Browser CLI

- `viewcode-browser` reaches the collaborative browser without MCP, for providers whose
  organization blocks MCP servers (or sessions run without ViewCode's tools). `POST /api/browser`
  runs the MCP preview tools' own handlers with the session credential's scope, so validation, the
  `preview` capability gate ("Agent browser access"), broker routing and the agent's current tab
  are shared with the `preview_*` tools; nothing browser-specific is reimplemented. Only snapshot
  output differs: a shell cannot receive an image, so the PNG is saved when an image is requested
  (`browserArtifactsDir`) and its path returned, with the same 20 KB bounding.
- The host is upstream's native Browser host (`preview/ServerBrowser.ts` and
  `apps/desktop/src/preview/DesktopBrowserHost.ts`), selected by the shared broker.
  Use its actual availability/status rather than requiring the deleted renderer
  `PreviewAutomationHosts.tsx`; native browser access works on supported server hosts.
- Show and tell (annotate with numbered pins and voice; `desktop/src/preview/PickPreload.ts`): what
  was being said at a pin is stored on the target (`said`) and reaches the agent as the record's
  `pins` lines. Never mark the comment text instead: the app commits the transcript at a saved
  cursor and cleanup may rewrite it. A record with `pins` is lossy to rebuild into a draft.
- `viewcode-review submit` is the same escape hatch for `submit_review_findings`, without which a
  reviewer on a machine that blocks MCP finishes its review but the Review panel stays empty:
  `POST /api/review-findings` decodes the tool's own input schema and runs the handler it shares
  with the tool (`makeSubmitReviewFindings`). It is on every session's PATH, as the tool is offered
  to every session; the playbook sends reviewers to it only when the tool is missing.
- CLI routes support both loopback TCP and Unix-socket local targets. A desktop
  no-port environment must not invent a TCP listener just to reach these services.

## Computer use

- The computer-use action transport is the CLI, not a separate MCP action toolkit. Managed Macs block client-supplied MCP servers for Cursor (team policy, enforced
  server-side; a server sent over ACP is accepted and silently ignored) and Claude
  (`managed-mcp.json`), so agents run the `viewcode-computer` CLI through their own shell. The
  CLI is a thin client: it POSTs to `/api/computer-use` with the session's credential, and the
  **server is the only gate**. The provider's own permission prompt is not one: in full access
  Cursor runs `--force`, Grok `--always-approve`, Codex `never` and Claude `bypassPermissions`, so
  ViewCode never sees the command. Everything (mode, running turn, denylist, approval, stale
  targets) is enforced in `ComputerUseService` against the contract schema, assuming the agent
  ignores every instruction and crafts raw requests with its credential.
- Because that prompt is not the gate, adapters answer it themselves (allow once, no card) for a
  session spawned with computer use when the shell command is exactly one plain invocation of
  that session's launcher (`packages/provider-core/src/server/computerUseCommand.ts`); otherwise every action asked
  twice. "Plain" is a conservative lexer over the raw command the provider will run (never a
  display title): words and quotes only, nothing a shell would chain, redirect, substitute or
  glob. The command word must be exactly `<shimDir>/viewcode-computer` (`computerUse.cli` on
  `McpProviderSession`), bare or wholly quoted, never the bare name: login shells (Codex runs
  `bash -lc`) rebuild PATH from the user's profile, so a workspace entry (direnv `PATH_add bin`,
  `./node_modules/.bin`) would let an agent that can write files plant its own
  `viewcode-computer` and have it approved. The instructions and `viewcode-computer help`
  (`VIEWCODE_COMPUTER_CLI`) give the agent that path, quoted the way the lexer accepts
  (`shellCommandWord`); the bare name still runs but the provider asks. Native Codex, Claude and supported ACP shell approvals use this recognizer.
  Cursor's SDK runtime has no shell-environment injection hook; do not claim the CLI
  shortcut works there merely because its native MCP tools do. OpenCode does
  not automatically approve ambiguous patterns: its request carries only per-command patterns with redirections dropped, so it cannot be
  proven plain. Claude under a managed policy that narrows Full access is the exception: the
  thread (and so the gate) is still full access, which would wave the action through unasked,
  so the adapter asks instead (the effective mode from enterprise policy in `ClaudeAdapter`).
- The credential is the MCP session credential with a `computer` capability, issued even when the
  provider never loads MCP; the thread always comes from the credential. The CLI's env
  (`VIEWCODE_COMPUTER_ENDPOINT`, `VIEWCODE_COMPUTER_AUTH`, PATH shim) rides the agent-device env
  seam (`withAgentDeviceEnvironment`) at supported adapter boundaries. Names avoid
  KEY/SECRET/TOKEN because Codex's shell env policy strips those. The mode is re-read on
  every request, so turning it off refuses input immediately. `McpSessionRegistry` and
  `ProviderSessionManager` compare capability eligibility on reuse and revoke stale grants.
  For shared Codex app-server processes, credentials are thread-scoped start/resume/fork
  config, never process-wide spawn env. Changing capability waits for that native thread's
  matching closed receipt before resuming new config; it never detaches the shared process
  or another thread. ViewCode-managed Codex uses `thread_unload_delay_secs=0` so native
  retention cannot make the refresh time out and silently replace conversation identity.
  `computerUseApprovals` is read live and never needs a provider restart.
- Instructions are a few lines: the launcher path, `help` (whose output is the manual), the focus
  rule, and that no other installed desktop or browser automation (osascript, screencapture,
  Playwright skills) replaces it. Like agent-device, and unlike a SKILL.md: no files to manage in
  providers' skill folders, nothing loaded when unused, and it cannot drift from the CLI.
  `computerUseInstructions` joins native per-turn app context through the ViewCode turn-guidance
  seam; Codex uses native app context and other providers get the ordinary-text fallback.
  Provider commands/compact text are not rewritten. Security never depends on the model
  following it.
- Approvals are native v2 runtime requests (`computer-use:<uuid>` ids), published by
  `ComputerUseV2Bridge` with their real owning run/session and the optional computer marker.
  `runtime.request.respond` routes through the native control service and shared responder,
  so WebSocket, HTTP, MCP and mobile all reach the same validation before any adapter. When input
  asks is the `computerUseApprovals` setting (`inputNeedsApproval`): `thread` asks for routine
  input unless full access is on both the thread and the live session, `risky` asks only for
  destructive-looking input, `never` asks for nothing. "For the rest of this turn" ends with the
  turn. Destructive-looking means a target label matching the heuristic, or a quit/close chord;
  it is not a detector. The setting is read with the turn before the hit test and again at every
  final check, so moving to a stricter value (or leaving full access) mid-action refuses an input
  that was not asked about instead of letting it through. **No input is dispatched while any approval in
  the environment waits** (`CU-CON-008`, computer-use and provider approvals alike): that, not
  window identity, is what stops an agent answering an approval for itself in a ViewCode window, a
  browser tab or a mirrored screen. The denylist (protected apps, ViewCode by name and `.app` path,
  the server's own process ancestry, browser tabs titled like ViewCode) is defense in depth. The
  worker asks the server to re-read the mode, turn, approvals and the freshly resolved native
  target twice per input: before it activates, raises or focuses anything, and immediately before
  native input, including an accessibility action's fallback click or typing. Only that last check
  takes the environment-wide dispatch lock, and an allowed one keeps it until the native action
  returns, even when the caller gave up; waiting in the worker queue and preparing the target hold
  nothing, so a slow observe cannot stall provider events. Approval publication and the tracking of
  provider requests share the lock, so no card can open between the final check and the input
  landing. Native pending runtime requests are read from v2 projections (user-input/auth-refresh
  questions are excluded); unreadable state fails closed. Live approval publication and
  native turn/session invalidation also reach the bridge before stale input can dispatch. Turn-end receipts and interrupts invalidate input immediately,
  without waiting for the thread projection.
- Two ways to act, chosen per step by the agent: accessibility refs (exact) and screenshot pixel
  coordinates (Codex style, for canvases, browsers and apps with no tree). Window ids, refs and
  shots are per-thread integers starting at a random per-run base; a newer observe retires a
  window's refs, only a window's newest shot accepts coordinates, and the driver re-reads the
  element or window bounds at dispatch and refuses on change. Every input returns a fresh shot.
- The driver is `native/computer-driver`, a ViewCode helper that links agent-desktop's core and
  macOS crates (Apache-2.0, pinned to one revision in its `Cargo.toml`). It replaced an xa11y
  worker, which exposed no native element identity: a twin control at the same path could receive
  the action. We build our own helper instead of shipping agent-desktop's CLI, MCP server or C FFI:
  those resolve and dispatch a ref in one call, which leaves no place for the two dispatch checks
  and the lock, and its `command_policy` is an argument preflight, not a gate. The rules (handles,
  the order of checks, refusals) are in `src/driver.rs` behind a `Desktop` trait and are tested
  without a desktop; `src/platform.rs` is the only code that calls agent-desktop.
- The server talks to the helper through `ComputerDriverClient.ts`: one child process, JSON lines
  on stdio, calls serialized. A child process because the accessibility API can hang or crash
  inside a misbehaving app. The server spawns it, so macOS attributes it to the app and it uses the
  app's grants. For a dispatch check the helper writes `{id, authorize, phase}` and reads
  `{id, nonce, decision}`; an allowed `dispatch` holds the lock until the helper's next line, so
  the helper writes nothing between that decision and the input returning. A lost or mismatched
  answer is never permission.
- Ref actions run in the background: press (agent-desktop's headless click chain, AXPress first),
  set-value (AXValue) and type --ref (accessible text insertion) act on the element itself, so
  they never activate, raise or focus anything. Only their synthetic fallbacks (no accessibility
  press, an ignored value), key, type --window, scroll and coordinate input bring the exact window
  to the front, after a fresh `prepare` check with `foreground` and a second `dispatch` check.
  Input results carry `tookFocus`, so the agent and the logs can tell the two apart.
- An observed control is acted on through agent-desktop's retained element token, which resolves
  the same native element or refuses; the helper still re-reads role and label live and refuses a
  control whose label changed, because an approval named the old one. agent-desktop finds the
  token calls with `dlsym` (three private AX symbols). Where they are missing, controls carry no
  identity and by-ref input is refused with a message pointing at screenshots and coordinates;
  private window activation stays out.
- Window handles survive a listing for as long as the window does (same pid and window id): the
  service lists around every screenshot and matches windows by handle. Windows not listed again
  drop their controls. Window bounds are re-read before every check and compared within half a
  point; coordinate input also requires the bounds the screenshot reported.
- Screenshots are agent-desktop's window-only capture (`screencapture -l`, no shadow), shrunk with
  `sips`. The image must have the window's aspect ratio, because the service maps pixels to
  points through the window bounds.
- Not carried over from the xa11y driver: Linux, menu and menu-bar targets, and the background
  synthetic-input experiment (`VIEWCODE_COMPUTER_BACKGROUND` and the agent cursor are inert).
  Typing without a ref needs an element that holds accessibility focus.
- The macOS desktop app ships the helper under `Resources/computer-driver`
  (`scripts/lib/viewcode-computer-driver.ts`), and the server finds it beside the resource monitor
  whose path the app already passes, so no bootstrap field was added; `build.sh` builds it when
  `cargo` is installed. A helper that fails to build does not fail the app build: computer use
  then reports itself unavailable. Make that fatal once a macOS build has been confirmed.
- The helper has not yet been built or run on a Mac: only its rules are tested, with a fake
  desktop, and the macOS code is type-checked. Treat every native behaviour above as unconfirmed
  until a real pass, including TCC attribution and whether endpoint security tolerates it.
- Input that takes the screen refuses with CU-CON-009 while the hardware event system reports
  input in the last 1.5 s (`CGEventSourceSecondsSinceLastEventType`, no Input Monitoring needed).
  The driver's own posted events can count as that input, so only input newer than the driver's
  last dispatch counts as the user's. It is a time window, never a latched pause: Synara's
  latched "input paused" state stayed on and blocked every action.
- Logs and approval text never carry typed text or values (approvals show a character count).
  The service logs one INFO line per request (thread, command, outcome or CU code, effect,
  tookFocus, duration) and one when the pause or a policy check refuses input (code, stage); the
  driver logs worker start, stop, per-op timeouts and shim rewrites. None carry labels, titles,
  paths, values or coordinates; window and ref ids stay at debug.
  Ad-hoc signed builds lose the TCC grant on every rebuild while System Settings still shows it on;
  the settings status line is a fresh check for that reason. macOS reads a process's grant once,
  so a status that is not granted discards the worker and the next check asks a fresh one; without
  that, granting while the app ran needed a restart.
  The first run on a managed machine should still be one `list-windows`.

## Command Code

- Native v2 driver `provider/viewcode/commandCodeAdapter.ts` uses the headless CLI (`cmd -p --output-format json`, `--resume <id>`). Its stdin
  closes after the initial prompt, so nothing can reach a running turn. A follow-up
  queues on the server like any other; a steer is delivered by interrupt and restart
  (`supportsSteeringByInterruptRestart`): the turn is stopped and a new one resumes the
  session, whose id arrives in `run_start` before any work. Never advertise active
  steering. The phone no longer holds a Command Code follow-up in its outbox while the
  thread is busy, because a message held there never became a queued run that could be
  steered. Tool completion alone is not a safe send boundary. A rejected follow-up must
  not mark the existing live turn as failed, since agent messaging uses that state to
  decide when to deliver queued work and return results.
- Its CLI loads MCP servers **only** from files (`~/.commandcode/projects/<slug>/mcp.json`,
  project `.mcp.json`, `~/.commandcode/mcp.json`); there is no flag, env var or
  mod API for a per-run config. Command Code does not advertise native MCP. It can work as a delegated
  worker (receive tasks, answers route back) and use authorized CLI service shims;
  never advertise native agent tools, interactive approvals, active steering or rollback
  just because the shell can invoke a shim.
- Usage reads Command Code's existing login and `/alpha/billing/*` endpoints
  for enabled, installed instances. `readAccountCredits` defaults on; an explicit
  off setting still prevents credential and billing reads. Successful readings
  are cached for five minutes. Monthly percentages use reported spend plus
  remaining monthly credits, not a plan-price table; five-hour and weekly caps
  come from `windowLimits`. Logs contain key source and request statuses, never keys.

## Pi

- Pi has no ACP mode, so it runs on its own JSONL RPC (`pi --mode rpc`), one process per thread. Pi stores the session; the session file from `get_state` is the resume cursor (`--session <file>`). A turn ends only on `agent_settled`; `agent_end` closes one run, and retries, compaction and queued steers can follow it. A message sent mid-turn is a native steer, so Pi advertises native steering. RPC mode has no `/compact`, so ViewCode's compaction command runs RPC `compact`.
- Upstream's native package (`packages/provider-pi/src/server/`) owns the driver,
  extension and permission bridge. The minimum is 0.80.5, the first published
  Pi with both session entries and settled events. The extension is written into
  the provider cache, loaded with `--extension`, and reads credentials/mode from
  the environment, so credentials never touch disk. It registers exposed MCP
  tools through a scoped HTTP bridge; Pi 0.99's exposure API adds native deferred
  tool visibility when available, but is not the minimum version. Outside Full
  access, a `tool_call` hook asks through `ctx.ui.confirm`, which arrives as an
  `extension_ui_request` and becomes a native runtime approval. Pi has no separate
  permission system, so do not omit this hook when MCP is unavailable.
- Health/model probes remain throwaway RPC sessions with no saved session.
  The native package validates launch flags and versions; do not restore the
  v1 probe's unconditional flags or assume newer MCP options work on 0.80.5.
  Instance environment, admin policy and the scoped device/browser/review CLI
  seams apply through the same native driver boundary.

## ACP and the ViewCode MCP server

- ACP agents with no protocol extensions of their own (Droid, Devin) use ViewCode flavors
  under `provider/viewcode/` with upstream `packages/provider-acp-registry/` and
  `packages/provider-acp/src/server/AcpSessionRuntime.ts`. A flavor supplies spawn,
  sign-in and config-option mapping; native ACP owns approvals, events, resume,
  MCP attachment and runtime instructions. They refuse unsupported steering;
  ACP agents differ on what a second prompt means. Providers with their own
  extensions keep their native upstream adapters.
- Cursor runs upstream's SDK driver only. The `cursor-agent` CLI runtime, a workaround for
  managed Macs, was removed on 2026-12-31 because the owner's company stopped using Cursor. On a
  Mac whose security tooling kills in-process SDK children
  ([managed-macos.md](../operations/managed-macos.md#cursor-agent-runtime-removed-december-2026))
  Cursor fails again; the fix is to restore that runtime from git history at commit `4ed6fca722`.
  A saved `runtime` setting still decodes and is ignored; a thread saved on a CLI session fails
  resume and gets a fresh session with a full handoff. A Cursor status that is not ready is still
  re-checked when the host wakes or unlocks (`cursorStatusRecheck.ts`).
- Antigravity's "could not find doneCh for checkpoint" (`AntigravityPromptFailure.ts`) fails every
  later prompt. The first failure restarts agy and resumes the same native session, which fixes a
  broken process. If the next turn on that native session fails the same way, the stored session is
  what broke, so the turn after opens a new native session with a full-summary handoff
  (`viewcodeAntigravityFreshSession.ts`, through Codex's rejected-history path in
  `ProviderTurnStartService`). It counts from the thread's stored runs and attempts, so it survives
  a server restart, and a fresh session gets its own two tries. One failure never drops a session.
- Droid keeps its own login, so `authMethodId` is optional in `AcpSessionRuntime`: Droid sends `factory-api-key` only when `FACTORY_API_KEY` is set (as Grok does with its key) and otherwise relies on the login `droid` stored. Device pairing needs a terminal, so ViewCode never starts it. Reacting to an auth-required answer instead does not work: a real agent's JSON-RPC error response reaches the runtime as a defect with only its message (effect-acp decodes plain error responses as dies, and the mock agent, which effect-acp also serves, hides that), so the code -32000 is gone. In ACP mode Droid ignores `-m`/`--auto`; model and autonomy are its `model` and `autonomy_level` config options, set per turn and capped at the org's maximum.
- Devin needs no `authenticate` at all: its ACP server uses the login `devin auth login` stored or `WINDSURF_API_KEY`, and only offers a browser method. Without either, `session/new` still succeeds and prompts fail, so the health check (`devin models list`, which needs a login) is where a missing sign-in shows. `--model` takes fuzzy family names at launch; mid-session changes pick the matching `model` config value (`matchDevinModelValue`). Devin can replay loaded history after `session/load`; the upstream ACP runtime owns
  replay/turn correlation. Do not restore the v1 `loadReplayQuiet` timer as an
  independent completion signal.
- Droid advertises no MCP transport and Devin `http: false`, so both only take stdio servers. On a TCP listener the MCP credential also carries `stdioBridge`, the stdio bridge started with `--url <endpoint>`; the native ACP MCP configuration hands an agent the authenticated stdio bridge
  on either listener. Unix-only sessions use the supported local bridge/proxy;
  never emit a fictitious loopback HTTP port for a socket-only server.
- Command Code, Droid, Devin and Pi participate in the first-run provider picker.
  Native provider-instance configuration and `provider/viewcode/firstRunProviders.ts`
  preserve existing choices. Project toggles remain subordinate to admin policy;
  CLI presence alone must not override an explicit off choice or launch a disabled provider.
- Every built-in provider is off until the user turns it on, on existing installs too.
  The contracts defaults (`resolveProviderInstanceEnabled`) still treat Codex and Claude
  as on, because upstream code and most server tests build settings in memory and rely
  on that. The ViewCode rule lives at settings load instead: `keepUnchosenProvidersOff`
  records an unchosen built-in as off, in memory, without rewriting `settings.json`.
- The wizard's done flag (`onboardingCompletedAt`) is per browser, so it cannot tell
  whether a server has a provider on. The chat asks the server instead
  (`components/onboarding/NoProviderPrompt.tsx`): per environment, it reopens the
  picker when that server's settings and provider snapshot both show nothing on.
  Keep the flag client-side; one browser meets many servers.
- MCP transport capabilities are native protocol capabilities, not a guarantee that tools loaded.
  Droid advertises no HTTP transport and Devin advertises `http: false`; prefer their
  stdio bridge. A session that lacks usable ViewCode tools must report that limitation,
  not silently pretend agent messaging, review submission or browser tools succeeded.
  `session/new` confirms a session, not a tool inventory, and an extra CLI MCP probe
  can itself be risky on managed machines.
- A chat that ends up without ViewCode tools must not start silently (OB8).
  Native runtime instructions explain the available tool path; the agent must say
  plainly when tools are absent and name the likely cause instead of silently
  substituting another provider/model. Managed policy is not bypassed by creating
  a project `.mcp.json`, changing user settings or starting an interactive login.
- Claude Code with an enterprise MCP config (`managed-mcp.json`, detection in
  `provider/viewcode/claudeEnterprisePolicy.ts`) rejects client-supplied MCP servers.
  The managed config is the organization's security control: ViewCode **respects it
  and never routes around it** (no project `.mcp.json`, settings files, env vars or
  edits to the managed file). `ClaudeAdapter` omits dynamic MCP when policy or
  `runWithoutViewCodeTools` requires it, preserving chat rather than killing every
  turn. Native notices and available capabilities explain missing tools. The supported
  fix is IT adding ViewCode's server to the managed config, not a hidden fallback.
- A provider CLI that exits on its own must be reported as that process exit with
  useful, bounded and redacted stderr, not as whichever request first touched the dead
  process. Native provider failures and ACP process-exit errors are the v2 boundary;
  do not reintroduce `ProviderService` or a v1 event ingestor to format the error.
- The MCP endpoint is announced on `127.0.0.1` even on a wildcard bind, on purpose (`mcp/McpSessionRegistry.ts`, `getHttpMcpEndpointHost`). Provider subprocesses are local, and MCP never crosses remote connections or tunnels, so "MCP unreachable from remote" is expected, not a bug.

## Reviews and GitHub accounts

ViewCode agent reviews remain the base: PR/local/incremental launches, findings,
ratings, Fix with agent, review ring and `viewcode-review`. Upstream's guided
review tour, review guides, quick actions, in-place confirmation, branch cleanup
and open-on-GitHub preference remain available alongside them. Review activities
are optional payloads on native system notices, not a parallel event protocol.
Fix undo uses native checkpoints and correlates completion or failure to the
specific rollback command.

GitHub transport uses upstream's API providers. The ViewCode routing boundary
pins one credential for a repository operation, including its mutations and
stack-rebase ownership decisions. Repository visibility probes can choose a
second authenticated account; explicit credentials, and upstream's per-owner and
per-repository login rules from Settings, remain authoritative. Never
call `gh auth switch`. SSH aliases such as `github.com-work` must resolve to the
actual API host while preserving repository/account selection. An Enterprise
host without a `github` label is GitHub only because discovery claimed it, so
the routed providers take its host from the provider context, never a
github.com default (`GitHubRoutedSourceControlProvider.viewcode.test.ts`). Test both
accounts with a repository inaccessible to the default account.

Upstream's clients call the API from Node with a token taken from `gh`, but a
managed machine's corporate CA, proxy or VPN may only be known to `gh`, which
ViewCode used for every read before v2. So a request to a host other than
github.com that fails before any HTTP answer is sent again through `gh api` with
the same token, and that host goes through `gh` for the life of the server
(`GitHubGhTransport.ts`, wrapped into the REST and GraphQL clients). github.com
never falls back, an HTTP refusal is an answer rather than a transport failure,
and the request error names the cause (an untrusted certificate, a refused
connection) instead of a bare "could not be read".

Enterprise Server has no pull request stacks, and it validates every field
against its schema before `@include` is applied, so `stack @include(if: false)`
still fails ("Field 'stack' doesn't exist on type 'PullRequest'"). Upstream now
keeps such fields in separate github.com-only documents (`*WithStacks`), so hosts
other than github.com get stack-free documents and report `stacks`/`stackActions`
false through `capabilitiesForHost` (`GitHubPullRequestApi.enterprise.viewcode.test.ts`).
ViewCode's own `pullRequestEnterprise.graphql` was retired for that in the 0.1.16 merge.

A fork's repository identity is its upstream (upstream's rule, `docs/internals/05_remote.md`), so the
Pull requests list reads the fork's `origin` beside it and flags the upstream rows (`upstream` on
the entry); clients give them their own group. One project can therefore hold two listed
repositories: resolve a ref by its repository, never by project id alone. An identity built while
`ssh -G` went unanswered still carries the alias as its host, and the cross-host rule then makes
origin win over upstream, so the resolver keeps it only for the negative TTL.

A project's review skill (`review/ProjectReviewSkill.ts`, rules in
`packages/shared/src/reviewSkill.ts`) is what the project's history teaches a reviewer. It is the
user's, not the repository's: one JSON file per project in the state directory, so two people on
one repository hold different skills. An agent learns it in an ordinary thread of the project and
hands it over with `submit_review_skill`; every review start names a file of the lessons that are
on. Every later review trusts that file, so only the thread the server asked to learn may submit:
do not loosen that to "any thread of the project", or any agent that reads a hostile comment can
poison all later reviews. Clients ask for learning when a chat of the project opens (`auto`), and
the server alone decides: never learned, nothing learning, a repository, a model, and
`reviewSkillAutoLearn`. Learning spends the user's plan, so keep the decision on the server and
the setting honoured.

Posting findings requires the active user-authorized path; scheduled runs,
agent-origin messages and review agents cannot silently post external comments.
CLI and MCP use the same service validation. Review/browser/computer shims get
scoped per-session credentials and must not log them. Cursor's SDK runtime does
not expose a process-environment hook: use its MCP review tools where a CLI
shim cannot be injected safely.

Native review Undo requires exclusive worktree ownership. A ready checkpoint alone
is insufficient: root checkouts and worktrees shared with idle or archived threads
are refused without file changes. `ReviewFixUndo.native.test.ts` exercises the real
native worker/filesystem restore in an exclusive worktree. The UI explains a known
unsafe scope with Undo disabled and preserves authoritative native refusal detail.
Do not reroute PR Fix to a different branch or fake conversation-only Undo to make
this restriction disappear.

## Pull request card

The chat's PR card (`apps/web/src/components/chat/prFlow/`, phone `features/threads/PrFlowCard.tsx`;
model and graph layout in client-runtime `prFlow.ts` and `prFlowGraph.ts`, so both draw the same
rows, lanes and edge colours) combines the thread's PR link
snapshot (the host's state), the host's checks, the agent's running command, and
`GitWorkflowService.pullRequestGraph`, which reads commits and conflicts from the thread's
checkout. That read must never write to the worktree, so conflicts come from
`git merge-tree --write-tree`. It needs Git 2.38 or later. Older Git exits with a usage error, the
graph returns `conflicts: null`, and the card only says "Conflicts with <base>", from the host.
The read never fetches. `<remote>/<base>` is only as fresh as the git status poll's background
fetch (`refreshStatusUpstreamIfStale`). Do not add a fetch per read; the card refetches after
every git command the agent runs.

The phone cannot pause an animation that scrolls off screen the way web's
`observeVisibleAnimation` does, so its conflict node ripples three beats when the
state appears and then rests. Web hovers become taps there: native sheets for the
clashing lines, an alert for a check's details.

The branch's fork point is the parent of its oldest first-parent commit, not `git merge-base`.
After the agent merges the base in, `merge-base` would move to the base tip and the base commits
that conflicted would disappear from the card.

Each PR card is a `pull-request` timeline row placed by `insertPullRequestRows` at the link's
`linkedAt`, which is when the thread got the link, not when the host created the pull request. A
pull request linked by hand later sits where it was linked. Folded cards render from the link
snapshot only and never mount the full card, so the graph and checks reads stay with the one
current card per thread.

While the git menu opens a pull request, the creating card at the end of the chat already draws
the branch: it reads the same graph RPC against the base `branchChanges.baseRef` names, with the
same input the pull request's card will use, so that card starts with the graph cached. When the
link arrives, the pull request's card takes over the creating card's rows
(`creatingRowsShown` in `ThreadPrFlowCard.tsx`): they stay put and only what is new opens in.
Any other card the conversation just received (its link younger than `PR_APPEAR_WINDOW_MS`)
mounts with `appear` and rises in. Either way it is never a hard cut.

"Checking it merges cleanly" needs `justOpened` (the link is under two minutes old). Hosts can
leave mergeability `unknown` for a long time, and a checkout on old Git cannot say either, so
without that window the card would spin forever.

The composer's **Create PR** chip runs `GitActionsControl`'s own quick action through its
`composer-chip` presentation, so the default-branch prompt, permissions and toasts stay the git
menu's. That presentation is a ViewCode change to an upstream file, guarded by
`GitActionsControl.viewcode.test.ts`.

The Review panel's review card (`ReviewCard` in `chat/ReviewProgress.tsx`) is drawn with the PR
card's exported row frame, lanes and shimmer label: the reviewer on the head lane with its live
step, its agents on the side lane. Keep the two cards one language; a change to the row frame or
the lane tones is a change to both.

"Resolving" survives reloads and other devices without stored state. The thread's latest user
message being the Resolve prompt, while its run is active, means the agent is resolving.
`prFlowResolvePrompt` and `prFlowResolvePromptNumber` must keep matching each other.

## Goals and debug mode

ViewCode goals/debug guidance are provider-neutral thread metadata, available
through clients and MCP. Hide upstream's native `/goal` UI to avoid competing
goal state. Debug guidance must not alter the provider's own permission policy.
Run goal is a client action, not a server command: it sends the visible
`threadGoalRunMessage` (client-runtime `threadGoal.ts`) through the normal send
path, so history shows what started the turn and a draft is created by its first
send as usual. There is no loop or queue behind it.

## Desktop local mode and phone access

- The desktop writes its backend's stdout/stderr to `server-child.log` as it
  arrives (`DesktopObservability.ts`). Upstream keeps the last 1 MiB in memory and
  writes it only after a crash, which lost every warning logged outside a span,
  since only in-span messages reach `server.trace.ndjson`. A merge that restores
  upstream's version fails `DesktopObservability.viewcode.test.ts`.
- By default the desktop backend listens on a Unix socket (named pipe on
  Windows), reached by the window through the main process as
  `t3code-backend://<id>/`; providers reach MCP through a stdio bridge. No TCP
  port. `T3CODE_DESKTOP_BACKEND_TCP=1` forces TCP.
- Network access relaunches the app on TCP for phone pairing; turning it off
  returns to socket-only. Desktop development mode always uses a Vite port.
- The Same Wi-Fi LAN self-test (`checkLanReachability`) runs once per shown
  address each time Connect phone opens, with "Test again" for a re-run, and
  dials loopback before the LAN address so a dead server is not reported as a
  firewall block. Endpoint security on a managed Mac once killed the app for
  this self-connection; ViewCode no longer targets such machines
  ([managed-macos.md](../operations/managed-macos.md)).
- One "Connect device" dialog serves both device kinds (user decision: computers had no
  front door). It opens on a picker of three picture tiles (user decision: pictures you
  click, minimal wording, no toggles): "Phone" shows the QR, "This computer" the link,
  minted with label "Computer", and "Another computer" pastes a link into
  `connectPairing` and needs no local server. Entry points say "Connect device"; files
  keep the `connectPhone` name.
- "Move this chat" (`chat/ThreadHandoffDialog*`) can link a connected, unlinked computer itself, only from
  its "Allow and move" screen and only at `HANDOFF_LINK_ACCESS` (lowest level a move works over). A computer
  the server already lists is never relinked there: that would replace the access the user chose.
- Connect phone (`web/src/components/connectPhone/`) is the user-facing path to
  that toggle, and every mode ends in a pairing QR the matching protocol-2 ViewCode app scans
  (no phone sign-in). Modes come from `resolveConnectModes`: Same Wi-Fi and Quick
  connect always (Quick connect and Tailscale sit under one Anywhere tab, Quick
  connect first); Tailscale only when the desktop finds the `tailscale` CLI on disk
  (PATH, then fixed install paths such as the Mac app's bundled CLI, which never
  joins PATH; never a spawn; `knownTailscaleExecutablePaths` in `packages/tailscale`
  is shared with the spawns, which fall back the same way), whose "Turn on"
  reuses `setTailscaleServeEnabled`. Launch turns Serve on only when the user opted in
  (`tailscaleAutoServe`, default off) and `tailscale status` shows a tailnet name;
  turning Serve off also sets it false. Pairing still gates every phone.
- Nothing runs `tailscale` on startup, a config read or a page load: endpoint
  security on managed Macs kills the process that spawns it
  ([managed-macos.md](../operations/managed-macos.md)). Only a Tailscale feature the
  user is using may: Serve, the Connect phone Tailscale tab, or "open in editor"
  from a remote client, which asks `server.resolveRemoteOpenTargets` when its menu
  opens (the config only carries the last answer). Server spawns go through
  `environment/TailscaleAccess.ts` (60s cache), desktop ones through
  `DesktopTailscaleGate`; both answer "allowed?" with `resolveTailscaleBlock`, where
  IT's admin policy outranks `VIEWCODE_DISABLE_TAILSCALE`, which outranks the
  `tailscaleEnabled` setting. `packages/tailscale` also checks the policy and the
  environment switch where it spawns, so a caller that skips the gate still runs
  nothing. Add a new reason there, not at a call site. The dialog
  does not offer upstream's hosted T3 Connect tunnel:
  Quick connect does that job on the user's own account, and a third choice only
  confused people. Native managed relay infrastructure remains upstream code, but ViewCode hides
  its promotions and does not expose the mobile Clerk/T3 Connect sign-in path.
  The relaunch kills the open
  dialog, so it leaves a timestamped `viewcode:open-connect-phone`
  localStorage flag (plus the tab) first and the root host reopens the dialog
  on boot. That works only because the packaged renderer keeps its
  `t3code://app` origin across socket and TCP modes; a mode-dependent origin
  would lose the flag. The flag goes stale after two minutes so a relaunch that
  never happened can't pop the dialog later.
- Quick connect (`apps/server/src/relay/`, `infra/viewcode-relay/`) is the recommended
  "Anywhere" path because the server dials **out** over one WSS connection on 443 to a
  Worker on the user's own Cloudflare account. On the managed Mac Tailscale is killed and
  cloudflared is blocked by TLS inspection plus an always-on VPN, but ordinary HTTPS to
  `*.workers.dev` and a long-lived WebSocket both work, so an outbound WebSocket through a
  plain HTTPS origin works where tunnels do not. The retained phone app only keeps an origin
  and speaks plain HTTP/WS, so the relay is TLS to the relay plus ViewCode's own pairing and
  session auth; it is not end-to-end encrypted and the docs and UI say so. The frame format
  (`packages/shared/src/viewcodeRelayProtocol.ts`) has a `sealed` flag for a future
  ViewCode-aware client, unused today. The forwarder reaches the server on its TCP port or
  its Unix socket, so desktop no-port mode needs no relaunch. State rides the auth-access
  stream as `viewcodeRelay`, like `managedTunnel`; the switch is the `viewcodeRelay.enabled`
  server setting and the host secret lives only in the secret store. The desktop backend is
  spawned with `--use-system-ca` so corporate TLS inspection does not break the socket.
- Quick connect carries WebSocket messages of up to 16 MiB (`MAX_WS_MESSAGE_BYTES` in
  `relay/relayForwarder.ts` and the Worker). Cloudflare lets a Durable Object receive
  32 MiB per message; it was 1 MiB, and that old limit made one large reply close the
  phone's or browser's whole socket. The host cannot ask the platform what it allows, so
  a link that drops while a message over 1 MiB is unconfirmed (no pong since) falls back
  to 1 MiB for the rest of the run (`makeLargeMessageSupport`). The Worker's own check
  only guards client-to-host messages, so an already deployed Worker passes large
  host-to-client messages unchanged and takes large client messages after a redeploy.
  Past the limit in force, a request's final reply (`Exit`) is swapped for a small
  failure of that one request and the socket stays up (`oversizedReplyFailure`); a stream
  chunk still closes the client's socket with 1009 and names the RPC tag
  (`Message too big: <tag>`), because the server would keep sending into a request the
  client no longer has. The server-side budgets stay as they are, since they keep phones
  fast and cover the fallback: bounded thread snapshots stop at
  `THREAD_SNAPSHOT_MAX_WIRE_BYTES` (Load earlier pages the rest over HTTP, which the relay
  chunks); replay and live batches split at `RPC_STREAM_CHUNK_MAX_BYTES`
  (`rpcChunkBudget.ts`); config and provider status messages, and the replies to
  refreshing or updating a provider, carry only the newest workspace catalogs that fit
  (`provider/providerWire.ts`). A stream fed by a callback queue (terminal output,
  resource telemetry) goes through `budgetRpcStream`: while a client is slow to
  acknowledge, the queue fills and the next pull would otherwise send the whole backlog
  as one message. Clients hold back a subscription whose opening data drew a 1009
  rather than reconnect into the same close (`isMessageTooBigFailure`).
- Quick connect is set up from the app by the server (`relay/ViewCodeRelaySetup.ts`), which
  runs `npx --yes wrangler@4` from PATH. A desktop without Node 22+ still works where the server
  is Electron-as-node (not Apple Silicon, whose backend is standalone ViewCode
  and needs Node on PATH like `npx viewcode-app`), so it downloads only npm (pinned version and integrity,
  `relay/bundledNpm.ts`) and runs its `npx-cli.js` under its own executable with
  `ELECTRON_RUN_AS_NODE=1`, a `node` shim first on PATH because wrangler's shebang, npm
  install scripts and esbuild's postinstall start `node` by name. wrangler itself is not
  bundled: its `workerd` dependency is about 100 MB per platform, and npx caches it anyway.
  Under `npx viewcode-app` a missing Node is a message, not a crash. `infra/` does not
  ship, so the server build copies the Worker's TypeScript sources to
  `dist/viewcode-relay-worker/` and setup stages them with a generated `wrangler.json`
  whose `alias` maps `@t3tools/shared/viewcodeRelayProtocol` to the flat copy; wrangler
  bundles at deploy time, so there is no second bundler. Only setup writes
  `viewcodeRelay.url` (`url: null` clears it): the settings RPC drops `url` from client
  patches, because the address and the stored host secret must change together.
- The relay requests identity from the local server; compression is owned by the edge.
  Cloudflare's edge rewrites `content-encoding` to the client's Accept-Encoding without
  transcoding, so a forwarded compressed body is mislabelled (`relayForwarder.ts`).
- A new relay address can be reset for up to an hour while a firewall categorises it,
  then work unchanged, so a reset is never terminal for the connector: it keeps retrying
  and only the wording escalates (`viewCodeRelayHealth.ts`). Each dial has its own
  deadline: undici waits minutes on an upgrade nobody answers, and the QR shows only
  while connected. Nothing in the dialog spins without end: setup steps and the
  connection carry their start time, every wrangler run is bounded, and past a couple
  of minutes the dialog explains instead of spinning.
- ViewCode's desktop identity must never match T3 Code's: production v2 profile folder
  `viewcode-v2` (the v1 profile was `viewcode`), app id `dev.viewcode.app`, Linux
  desktop entry `dev.viewcode.app.desktop` (`dev.viewcode.app.dev.desktop` in dev).
  Electron takes the X11 WM class and Wayland app_id from that entry name
  (`resolveLinuxDesktopEntryName`), and the packaged `StartupWMClass`, the D-Bus
  capture name the GNOME extension allows and the KDE capture helper all follow it;
  T3 Code's `com.t3tools.T3Code` would make docks group the two apps. Sharing T3's
  profile shared its IndexedDB lock and cached projects, which stalls first run
  on "Still connecting". A non-default `T3CODE_HOME` also owns its Electron
  profile under `userdata/electron`, resolved before Clerk initializes storage;
  isolating only the server database still lets concurrent desktop runs share
  IndexedDB and authentication state. The default home uses its installed v2 profile; native first-run local-storage
  migration reads the v1 profile without sharing its locked Chromium databases.
- Mac packaging has two `afterPack` hooks: upstream's `macos-after-pack.ts`, and
  `mac-local-sign-after-pack.ts`, which runs upstream's first and then signs with the local
  identity. The mac branch of `createBuildConfig` must not overwrite the local one.
- Managed runtimes under `<home>/tools` are never reused from or migrated out of
  `~/.t3`: T3 Code may still run them, and it pins different releases. When
  Antigravity does not resolve, `AntigravityInstallation.ts` only reads T3's
  install record to name it in the error, and only for the default home, so
  dev and test homes never look outside themselves.
- The same holds for the mobile app (`apps/mobile/app.config.ts`): package
  `com.viewcode.app[.dev|.preview]`, schemes `viewcode[-dev|-preview]`, so it
  installs beside the store T3 Code app without Android asking which app opens
  a link. Linking still accepts `t3code://` (the Android widget builds that
  scheme but targets our package explicitly), and QR payloads accept both.
  The EAS project comes only from `VIEWCODE_EAS_PROJECT_ID`/`VIEWCODE_EAS_OWNER`:
  the config is dynamic, so `eas init` cannot write the ID itself, and the cloud
  builder re-evaluates the config, so the ID must also be an EAS environment
  variable (`docs/user/android-app.md`). Without an ID, OTA updates are off.
- A provider that ships as an npm package and is not installed gets an npm install
  action when npm is on PATH (`offerNpmInstallWhenMissing` in provider-core's
  `maintenanceResolver.ts`), and Settings shows it as Install
  (`providerInstallPresentation.ts`). It reuses the update runner, which verifies the
  provider afterwards. A configured binary path gets no offer, since npm would not put
  the executable there. Upstream stays manual-only for a missing provider.
- A provider command that is not found re-reads the login shell's PATH once before the launch
  is refused (`provider/viewcode/shellPathRecovery.ts`, wired where `ProviderInstanceRegistry`
  builds `executableMissing`, so every driver shares it). The startup read has a 5 second
  limit in the desktop app and in `os-jank.ts`; a shell that is slow right after a reboot
  misses it, and until a restart every installed CLI was "not found". The retry is
  asynchronous, shared between callers and held to once a minute, so a provider that is
  really not installed does not start a shell on every launch. POSIX only.
- A checkpoint leaves out what the server cannot read instead of failing: unreadable files
  keep their indexed version (upstream #38862, ported by hand), and a directory that can
  be listed but not entered is excluded (`GitVcsDriver.ts`, guard
  `GitVcsDriver.viewcode.test.ts`). Upstream's `--ignore-errors` alone does not cover the
  directory: git dies there, and an unzipped archive with mode 644 folders failed every
  checkpoint in the project. The guard needs a non-root user, so it is skipped as root.
- "Add project" lists saved environments that are not connected yet, disabled with their
  status, and opens Connections settings only when none is saved (`resolveAddProjectStart`).
  Filtering them out sent a click to Settings whenever this computer's own connection was
  still coming up.
- Returning to the phone must not show a reconnect when the socket survived. A long
  resume probes the session instead of replacing it (`connection/supervisor.ts`, guard
  `supervisor.viewcode.test.ts`), a silent better route gives way shortly after another
  route answers (`connectOverRoutes`, guard `driver.viewcode.test.ts`), and the chat's
  connection pill waits out the show delay (`useDelayedConnectionStatus`). Upstream
  replaces the session at once; a merge that restores that brings back "Reconnecting…"
  on every return to the app. The phone's route order and retry ceiling live in
  `apps/mobile/src/connection/viewcodeConnectionOptions.ts`, not inline in `runtime.ts`:
  upstream #46848 set Android to "saved" order in that call, and the merge kept it, so every
  connect away from home waited 2.5 s on the LAN route again. iOS has no native app, so those users run the web app in a
  phone browser, which kills a hidden page's socket silently: there a return sends the
  phone app's wakeups (`apps/web/src/connection/visibilityWakeup.ts`) rather than the
  desktop one, whose 15-second probe waited on the dead socket.
- The mobile app has no active T3 Connect, Clerk or hosted-relay sign-in path. Phones reach an
  environment only by pairing QR or Add environment with a direct URL (same Wi-Fi,
  Tailscale, or Quick connect, which is just an ordinary `https` address), and
  notifications come from each environment through Expo push. Visible "T3" text
  says ViewCode; internal names (`T3ComposerEditor`, `font-t3-*`, `T3Wordmark.tsx`,
  `t3code://`, env var names) stay for upstream merges. `lib/runtime.ts` still
  provides disabled native managed-relay services and `connection/platform.ts` an empty
  `CloudSession`, because the shared `client-runtime` layers require those
  services. Client-runtime keeps upstream's relay route kind for web and desktop;
  mobile never creates one and drops only an environment's relay route (not the
  environment) when it loads the catalog. **Merge constraint:** preserve the disabled cloud services without reviving
  hosted sign-in/navigation. Keep ViewCode `app.config.ts`, app identities, pinned
  native dependency cohort (no `@clerk/expo`) and Settings screens while adapting
  shared protocol/runtime contracts. Upstream mobile redesign files may be dormant;
  their presence does not authorize mounting them.

## Sidebar

- A merged pull request does not settle its thread straight away
  (`orchestration-v2/viewcodeMergeSettlement.ts`). A merge is often one step of the task, and
  the agent's next steps waited for it, so upstream's rule settled threads with work left. The
  sweep sends the agent one message (a repeated command id, so later sweeps are no-ops) and
  settles once a run has ended after the merge. Merges older than six hours settle as before, so
  an update never wakes every old thread at once. The wake speaks for nobody, so `mergeWakeAllowed`
  skips a thread the user stopped or snoozed and one that is out of usage; it settles once the
  wake window has passed. Nothing clears `limitRecovery` after a thread runs again, so it counts
  as out of usage only while it names the latest run. A thread paused with the agent Stop control is skipped too: the paused
  set is its own service (`agents/AgentPause.ts`) so the sweep reads the set `AgentMessaging`
  writes. `server.ts` must give both the same `AgentPause.layer`.
- Two views (user decision), switched above the list and remembered. Projects is the fixed
  shape: rail, project folders, chats, each chat's agents. Inbox lists every chat across
  projects by what it wants: Needs you, Done, Working, Earlier (client-runtime
  `state/viewcodeInbox.ts`). Neither regroups by time. A chat moves as one with its agents. A
  failure counts as Needs you only until the chat is opened, or one old failure would hold the
  top for good. Settled chats stay in Projects. The open chat always shows, even in a folded
  group. Order and timing are T3 Code's inbox tracker (`threadInbox.ts`): a chat goes to the top
  when it comes back and stays in Working for a moment after its run ends. Keyboard traversal
  and shift-selection follow the view on screen. Grouping, sorting and the attention counts live in
  client-runtime `state/threadArrangement.ts` so web and mobile arrange a folder alike.
- An agent's group comes from `resolveSpawnedAgentRowStatus`, the status its row in
  the lead's chat shows; an agent with no session and no turn is done, not working.
  `sortChatAgents` and `flattenChatRows` must use the same group rule, or a group
  splits into two runs with two labels. Mobile passes one that counts a paused
  agent as Needs you, since it waits for Resume.
- Rows read in columns: icon, title, pull request, status or time, provider. The status mark
  replaces the time instead of joining it and speaks for the chat alone. A folded chat's agents
  speak before their total: the count that need the user, else the count working
  (`FoldedAgentsMark`), so folding never hides one that waits; the full breakdown is in the
  hover card and the disclosure's label. That mark must not carry `tabular-nums`, which the
  theme quiets as metadata. Outside its folder (Inbox, Pinned) a row leads with its project's
  icon; inside it, with the machine when that is not this one. No row marks its machine while
  the folders in view are all on one (`showMachine`). Bold means a
  finish the user has not seen. Group labels inside a chat's agents were dropped because the
  marks say the same; finished agents still fold behind "N done" beside unfinished ones.
- A folder's Settled group has one "Archive all" (`settledArchiveTrees` in
  `sidebar/sidebarFolderSections.logic.ts`, adapted from J3 Code). It always asks first, whatever
  `confirmThreadArchive` says, and archives each settled tree agents first, then the lead. Where
  a thread's server cascades (`threadArchiveCascadesAgents`) its agents on that computer are left
  to it; a thread on another computer than its parent (a delegated task) is always sent, since
  no server archives another's threads. The "agents are archived with it" line is shown only
  for agents that will be (`archiveTakesAgents`): same computer, not at work. A tree with a thread on a connection that cannot operate threads is left out, and the
  control hides when none is left. Only Projects has the group.
- Ctrl+Tab is the recent-chat switcher only (`thread.recent.*`, upstream's
  `recentThreads/RecentThreadSwitcher`). Upstream gave the key to `thread.next` and migrated
  saved configs; ViewCode's defaults and `LATE_DEFAULT_KEYBINDINGS` undo both
  (`keybindings.viewcode.test.ts`). ViewCode's own raw-key switcher was removed as a duplicate.
- A thread never opened counts as seen (`hasUnseenCompletion`), so a fresh install does not
  light up its history. Rows get their agent counts as four numbers so memoised rows only
  re-render when their own counts move.
- Web readers of the whole shell list take a narrow selection, not the list
  (`state/viewcodeShellSelections.ts`): a streaming thread updates its shell several times a
  second, and each update used to re-render the sidebar, tab strip, Active agents bar, Stop
  button, side chat dock and review rows. The sidebar reads the quiet list as upstream's does
  (live while searching); a selection that orders by `updatedAt` reads the live list and holds
  its result. Sidebar rows glide with `lib/listFlip.ts`, not `@formkit/auto-animate`, which
  kept a 2 s timer and an IntersectionObserver per row and never released removed lists.
- Folder sort is per logical project key: web keeps it in `uiStateStore`
  (`folderSortOrderById`, the default stored as no entry), mobile for the session
  like its other folder state. Status lists chats that wait on the user first;
  Recent and Name are plain orders.
- macOS traffic lights: the desktop window-controls sync marks `<html data-macos-window-controls>` from
  the desktop bridge (`hidden` in fullscreen), and the layout is CSS keyed on it,
  so a browser previews it by setting the attribute. Do not move the offsets back
  into React state. Title row content is measured from the left edge of its own
  column (the sidebar or main column starts after the rail), and with the sidebar
  collapsed or shown as an overlay the main column starts 12pt after the lights,
  because the rail alone is narrower than the three buttons.
- The title bar is a native-style strip: lights, then one fixed group of the
  sidebar toggle and back/forward arrows (`SidebarControl` in
  `AppSidebarLayout.tsx`), so it stays put when the sidebar collapses. The sidebar
  leaves its title row empty for it; search, the environment filter and New
  share the row below. The brand is the mark at the foot of the rail (`RailHomeMark`: Home
  link, version in its tooltip, printed under it only for the saved "Version pill" choice, since
  themes without artwork resolve every mode to "pill"); the rail's top is under this group.
  Title content clears
  `--workspace-titlebar-controls-width`, so widening the group means changing that
  one variable. The browser hides its forward stack, so forward availability is
  tracked from router history events (`lib/historyReach.ts`) and starts unavailable
  after a reload.
- The project tint follows only the project picked in the rail: with All, or a
  project without a colour, the sidebar stays neutral and the composer glow keeps
  the theme accent (user decision). It is `--project-accent` on a `display:
  contents` wrapper around the shell, since `components/ui` takes no dynamic
  classes; nothing re-renders when it changes. Layer strengths come from
  `shellTint.ts` per theme, written beside the palette by `themePalette.ts`; its
  test holds every built-in theme to readable contrast under the tint, so a new
  theme must pass it. The wash is a whisper (7.5 % to 2.5 % on dark): at the
  design's 10 % the whole left side read as a grey-tinted plane (user decision).
  The project colour stays strong on the rail tile, the folder badge, the edge
  bar and the open row. The composer change is limited to the glow's colour and
  alphas; the halo can be turned off, the running light cannot. The running light
  is stepped to 30 updates a second (`steps(96)` over 3.2 s) and paused while off
  screen, in a hidden window or under reduced motion (`lib/visibleAnimation.ts`):
  every update draws a new frame over the composer's backdrop blur, so do not return it to
  `linear`.
- Mobile's thread composer wears the same glow (`features/threads/composerChrome.ts`):
  the thread's project colour, else the theme accent (`--color-focus`), with the
  `shellTint.ts` alphas; mobile has neither setting. Android cannot draw a coloured
  shadow on every version and React Native has no conic gradient, so the halo is
  stacked rings and the running light is SVG wedges drawn once and spun with a
  Reanimated transform under an opaque cover (nothing repaints per frame; off under
  reduced motion and while another screen covers the thread). The Active agents bar
  and the checkout strip are glued to the composer and step aside while the
  keyboard is up.
- Project colour lives on the folder badges and the composer glow. The top bar and the
  tabs carry none (user decision: a coloured header read as a second layer).
- The tab strip is per project, like the rail and the sidebar. `threadTabsStore` still keeps
  one list per environment (a tab on another machine never shows here), and
  `OpenThreadTabs` shows the tabs that share the active thread's project; the strip shows
  as many as fit its measured width, at most six, and folds the rest into a "+N" menu, the
  active tab always shown; with no room for a tab and the menu it draws the active tab alone.
  Tabs were cut at the strip's edge when a panel narrowed the chat column. Every open thread
  across projects in one strip was unreadable past a handful (user decision).
  The ViewCode default ("Obsidian", id `viewcode-teal`) is one neutral black family with no
  cast: window `#080808`, sheet `#0e0e0e`, raised `#161616`. Separation comes from hairlines and
  the composer, which is the one raised card; teal sits only on actions. Its light half is warm
  paper, not the earlier blue-grey, so both halves read as one theme (user decision, after a
  side-by-side against Synara).
- The shell is one calm surface (user decision, after a tinted panel, a darker
  rail and a glowing Chrome-style tab read as forced, and full-length hairlines
  read as unfinished): title bar, rail and sidebar share the sidebar colour, and
  the work area is one floating panel, Linear-style, inset 8px with 12px corners,
  a faint edge and a soft lift (`--vc-sheet-inset`). Nothing draws a line across
  the window. The selected project and chat are soft neutral fills; a project's
  colour stays on its folder badge and the composer glow.
- Provider usage rings, Settings, Pull Requests and Connect phone stay at the
  bottom of the rail (user decision); the sidebar has no footer of its own.
- Panel motion tweens layout. Upstream slides only the panel's content and
  steps the layout once (the sidebar gap, the right panel's width, the terminal
  drawer's rows), so the page is still for 200ms and then jumps its full width in
  one frame; a frame capture showed exactly that, and the user called it fake.
  The sidebar gap (`viewcode-theme.css`), the right panel host and the drawer
  (`index.css`) now tween on `--ease-drawer` with their content, which re-lays
  the sheet out per frame; the chat column keeps its width inside the sheet, so
  that reflow only re-centres it. Opening holds the panel at zero for two frames
  after mount (`PreviewPanelShell`, `PersistentThreadTerminals`) because the
  content's mount stalls the main thread for 100ms+ and otherwise ate the
  animation's first frames. Keep the three on one curve when touching any of
  them. The collapsed sidebar parks with its right edge under the rail's, not
  fully off screen: the sheet moves the sidebar's width, so a park 3rem further
  out made the two edges travel different distances on the same curve and
  opened a strip between them for the whole motion (the "trail"). On window
  glass the rail has no fill, so the part under it is clipped from the same
  transitioned length instead.

## Thread details

The thread details card docks at the right edge of the chat, full height, when the canvas
leaves the chat at least `DOCKED_MIN_CHAT_WIDTH` beside it
([threadDetailsCardLayout.ts](../../apps/web/src/components/chat/threadDetailsCardLayout.ts));
otherwise it is the popover. The header's thread details button is the one toggle. The docked
look and the narrower chat minimum are adapted from J3 Code (MIT).

- Docked visibility is one app-wide client setting, `threadDetailsDockHidden` (missing means
  shown), so hiding the panel in one chat hides it in all and survives a restart. Upstream's
  per-thread `inlineOpen` in `rightPanelStore` is kept but not read for this. The popover
  still uses the per-thread `popoverOpen`, opens and closes per use, and never changes the
  app-wide choice, also when a narrow window forces it.
- This replaced the `inlineThreadDetails: false` product policy. Under that policy a wide
  window still resolved the presentation to "inline", so the button toggled a flag for a card
  that was never rendered: pressed, and nothing to see. Never gate only the rendering; the
  canvas, `ChatView` and the card all follow `detailsCardDocks`.
- `threadDetailsPresentation: "popover"` (Settings → Appearance → Open thread details as)
  keeps the popover at every width. The draft hero never docks.
- The canvas is what is left beside the sidebar and an open right panel, so the one width
  rule also decides whether the card fits left of that panel.
- The first docking turns on context, usage limits and machine load for an install that had
  all three off (`seedDockedThreadDetails`, recorded in `threadDetailsDockSeeded`). It runs
  from an effect because the card docks by default without a click.
- Machine load polls only while its row is mounted and the page is in view; a hidden or
  popover-closed card renders no rows.

Guards: `threadDetailsCardLayout.viewcode.test.ts` and the "thread details dock" tests at the
end of `ChatView.browser.test.tsx`, which load the app's styles because that file runs unstyled.

## Account usage

- Account limits live in the app rail's usage rings; the composer ring stays scoped to the
  selected provider and thread context. The rail reads the environment of the open thread
  (or draft), including remote servers, and falls back to the primary environment when no
  thread is open (`resolveRailEnvironmentId`), rather than the desktop's local credentials.
- Opening either usage panel reuses readings less than a minute old. A shared
  per-environment, per-instance guard coalesces in-flight probes and limits retry
  attempts after failure. Closing the panel stops UI updates, not the server probe.
- On macOS, Claude's banked resets need its Keychain login, which ViewCode reads
  only after the per-environment opt-in `claudeKeychainUsageEnabled`
  (Settings → Providers), like Cursor: a read can raise a macOS prompt on the
  server's screen that a remote client cannot answer. The read is bounded at 30
  seconds and cached until the account in `~/.claude.json` changes, the opt-in
  toggles, Claude refuses the token, or (at most every 15 minutes) the token has
  expired. Only the default config directory is read, because any
  `CLAUDE_CONFIG_DIR` makes the CLI suffix the Keychain service name
  (`provider/claudeCredentialStore.ts` and `provider/viewcode/claudeResetCredits.ts`). With the opt-in off, the count can still come
  from a recent Claude Desktop usage-cache response for the selected CLI
  organization; cache-only counts cannot authorize redemption. A login that
  cannot be read sets `resetCreditsUnavailableReason` so clients explain the
  gap instead of showing nothing; missing data is unknown, never zero. A banked
  credit can exist before it is usable immediately.

## Phone notifications

- Upstream's push path is T3 Connect: the server publishes agent activity to
  the hosted relay, which sends FCM/APNs after a Clerk sign-in. The ViewCode
  mobile app has none of that, so each environment sends its own notifications
  through Expo's push service (`notifications/PushNotifications.ts`). The phone
  registers its Expo token with `push.register` over its normal connection; the
  environment keeps it per auth session in `<stateDir>/push-devices.json` and
  drops it on auth-session revocation, when the session has expired (checked before
  every send), on `DeviceNotRegistered` from Expo, or when the same token
  registers from a new session. The phone has no Live Activity or relay
  registration path, so Expo push is the only one.
- Decisions read the native thread's current shell, like `AgentAwarenessRelay`, so a
  turn is "finished" only after the service saw it working; the first sighting
  and a recovered/imported idle shell never notify, and a native run notifies once.
  Events come from native `EventSinkV2`, not the removed v1 engine stream. A
  turn stopped by a usage limit or a throttle stays quiet: the
  `viewcode.usage-resume` note says what happens next, and only the automatic
  resume (`USAGE_RESUME_AUTO_SUMMARY`) notifies as "resumed". Keep that summary
  constant if the wording changes.
- Expo has no Android notification group key, so a child agent's notification
  is titled with its lead instead; the tap still opens the child.
- On Android the native `AgentMessagingService` (module `t3-agent-notifications`)
  replaces expo-notifications' Firebase service. It handles relay messages
  (`t3_kind=agent_activity`) itself and must keep passing everything else to
  `super`, or Expo pushes stop showing. Expo pushes use the `agent-alerts`
  channel the app creates when it asks for permission.

## Session import

- Four sources share one scan → list → import flow: Claude Code and Codex
  session files, a T3 Code install (`t3code`, `project/T3CodeHistory.ts`) and
  Cursor (`cursor`, `project/CursorHistory.ts`). Nothing is imported by
  default: sessions are picked one by one. Agents reach the same flow through
  the `history` MCP toolkit.
- **A bare `AgentSessionScanner.layer` lists only Claude Code and Codex.** The
  Cursor and T3 Code readers are optional services, so a scanner built without
  them skips both sources and only logs a warning when it is built. server.ts
  provides one `project/ViewCodeAgentSessionScanner.ts` layer to the v2
  importer, the MCP tools and the WebSocket handlers, which also keeps one
  import read lock; `runtimeLayer.ts` must not build its own
  (`runtimeLayer.viewcode.test.ts`).
- **Never open T3's source database read-write.** T3 Code may be running.
  The legacy reader attaches the file with `mode=ro` to a private temp database,
  copies the needed rows in one read transaction, detaches the source, and reads
  and deletes the copy. Reads are synchronous `node:sqlite`, so they copy only
  projection rows (never `orchestration_events`). Legacy schema support is kept separate from native v2 reading
  (`project/T3CodeHistoryV2.ts`); unsupported tables/columns surface as the
  scan/list warning instead of fabricating a transcript. V2 reads its native
  projections through a bounded read-only transaction; it never opens the source
  for migration or writes events back.
- T3's home is `~/.t3` (`userdata`, then `dev`), preferring `statev2.sqlite`
  before `state.sqlite` in each location. `T3CODE_HOME` is not honored:
  ViewCode reads that variable for its own home, and a path equal to our own
  `dbPath` is never offered.
- T3 threads import as `import:t3code:<t3 thread id>`, independent of the
  instance they continue on, so a model change in T3 never duplicates them.
  `getImportedAgentSessionSources` knows this naming. Native import binds a provider session only when provider/account
  identity matches the selected continuation; other sources start through a
  portable handoff. Do not revive the v1 binding table or `ProviderCommandReactor`
  to continue an imported thread.
- **Cursor's stores are private and change often** (composerData `_v` 16–18,
  three CLI versions in two weeks), so they get the same read-only treatment
  as T3's: each SQLite file is attached `mode=ro` inside one read transaction,
  only the rows of the chats asked for are read (the editor's `state.vscdb`
  can be 140+ MB), and an unexpected shape is an "unsupported" warning. The
  CLI (`~/.cursor/chats/<md5 of folder>/<chat>/`): `meta.json` places the chat;
  `store.db` `meta['0']` is hex JSON naming a root blob, the root is protobuf
  whose field-1 entries are message blob ids in order, messages are JSON and
  the typed prompt sits in `<user_query>`. It also holds `blobEncryptionKey`,
  which is never read into a result or logged. The editor (`Cursor/User` in
  each platform's app-data folder): `workspaceStorage/*/workspace.json` maps
  storage ids to folders (several ids per folder), `composerHeaders` places
  chats, `cursorDiskKV` has `composerData:<id>` and `bubbleId:<id>:<bubble>`.
  Cursor threads are `import:cursor:<chat>` (editor chats `editor:<id>`) and
  continue with a portable handoff: ACP `session/load` of a CLI chat is untested. Chats
  ViewCode ran itself live in `~/.cursor/acp-sessions`, which is not read.
- `agentSessions.list` reads the recent transcripts without writing and marks
  junk `hidden` with a reason (`classifyAgentSession`): Codex sub-agent and
  internal rollouts, sessions opened by an agent message (Traycer or
  `<viewcode-agent-message>`), sessions whose user messages are only injected
  context, and one-message fragments under 200 characters. Hidden sessions are
  still importable behind "Show hidden".
- `agentSessions.import` takes an optional `sessions` list. Without it (older
  clients) it imports everything recent except Codex internal runs. The recent window remains 60 days.
- Codex writes sub-agent rollouts beside main ones: `session_meta.payload.source`
  `{subagent: {thread_spawn: {parent_thread_id}}}` (rollouts spell it
  `subagent`, the app-server protocol `subAgent`). A child nests under its
  parent when the parent is imported in the same run or already exists
  (second pass for children that arrive first); otherwise it imports flat.
  Titles skip injected blocks and Traycer headers.
- Imported threads have `import:` ids. "Remove imported sessions" archives
  them (restorable from Settings → Archive) and pre-checks only those never continued under native run/provider state.

## Brand assets

- `assets/viewcode-icon.svg` is the approved production icon source;
  `assets/viewcode-mark.svg` is the code-bracket and git-branch emblem alone. Production
  exports come from `icons:export:production`; development and preview retain
  their existing assets and Icon Composer path. Keep exported assets under T3's
  file names so upstream merges preserve the paths. iOS and apple-touch exports
  must be opaque and full bleed because the OS masks them. macOS uses the
  824px-on-1024 grid with a baked shadow; `.icns` is built from the PNG at package
  time. Android production layers are separate from development/preview so a
  production redraw cannot replace those channels' artwork.
- The Mac build leaves out upstream's `assets/{prod,nightly}/Assets.car` and its
  `CFBundleIconName`: those compiled catalogs hold T3 Code's icon, and macOS 26 draws them
  instead of `icon.icns`. Shipping one needs a catalog compiled from ViewCode's own art.
- In the UI the mark is `T3Wordmark.tsx` (T3's name kept for the same reason).
  The mark is flat everywhere: white on dark surfaces, near-black on light ones,
  with teal ring centres in both. Brand colors stay fixed rather than following
  each theme's accent; Android silhouettes use the separate monochrome source.
- Generated worktree branches use `vc/` (`WORKTREE_BRANCH_PREFIX` in
  `packages/shared/src/git.ts`). Keep `t3code` in
  `LEGACY_WORKTREE_BRANCH_PREFIXES`: threads created before the rename sit on
  `t3code/<hex>` branches and only get their generated name if that still reads
  as temporary. The `t3code://` scheme, socket paths and env vars keep T3's
  name.

## Mermaid diagrams

- Architecture and stack diagrams with real logos come from a vendored copy of
  caru-ini/stack-diagram (MIT) in `apps/server/src/diagrams/stack-diagram/`, its public gallery
  step removed. The files are embedded (`stackDiagramSkill.generated.ts`, regenerate with
  `node scripts/generate-stack-diagram-skill.ts`) and written to `~/.viewcode-tools/skills/` before
  the first turn, because the agent's shell has to read them in dev, the desktop app and the single
  executable alike. `VIEWCODE_DIAGRAMS_GUIDANCE` points there. It shows a screenshot, not
  `html_render`: passing a 100 KB page through a tool call costs the model as much as writing it.
- Originally ported from upstream `5e35272fd` with our own look. On an upstream merge,
  preserve the theme/ink behavior in `apps/web/src/components/chat/MermaidDiagram.tsx` and for the
  mermaid branch of `pre` in `ChatMarkdown.tsx`; `chat/MermaidCodeBlock.tsx` owns the ViewCode frame and controls rather than
  replacing it with a second native diagram renderer.
- Colours come from the live CSS tokens (`chat/mermaidTheme.ts`), resolved
  through a canvas because palettes are written in oklch, and the palette is
  part of the render cache key, so a theme switch re-renders. `theme`,
  `themeVariables` and `themeCSS` are secure keys: a diagram's own `init` or
  frontmatter cannot restyle it, though `look: handDrawn` still works.
- Group colours are appended to the source as Mermaid `class` statements,
  planned from a pre-parse of the flowchart. Author `style`/`classDef` colours
  win: Mermaid inlines them with `!important`, so we skip styled nodes (all of
  them when `classDef default` sets a fill). An author fill without a readable
  `color` keeps the theme's text colour, so `planFlowchartInk` appends an ink
  `classDef` with a readable `color` for those nodes and subgraphs. It has to
  be a class: with SVG labels only a class's `tspan` rule reaches subgraph
  titles and beats an author's own low-contrast `color`.

- Mobile draws diagrams in a WebView (`apps/mobile/src/components/MermaidCodeBlock.tsx`)
  with Mermaid from jsDelivr, pinned to the web app's version by URL and SRI hash in
  `mermaidDiagram.ts`. Bumping `mermaid` in `apps/web` means updating both there; the
  hash is `openssl dgst -sha384 -binary dist/mermaid.min.js | openssl base64 -A`. The
  markdown module only exposes `renderCodeBlock`, withheld for a trailing fence that
  has not closed yet, so a streaming diagram is never rendered half-written.

## Read aloud

- Upstream's Settings → Voice brings its own read aloud (the `readAloud`
  preference, with cloud speech providers) and dictation (`composer.dictation`).
  ViewCode's stay beside them, with separate settings and commands: read aloud in
  Settings → Voice (`readAloudVoice`, `readAloudRate`, the reply speaker
  button) and local dictation (`dictationEnabled`, `composer.dictate`). Neither
  replaces the other; check both when changing speech.
- Settings → Voice opens on two cards of tiles, You talk and It talks (`settings/VoiceTiles.tsx`,
  `voicePlaces.logic.ts`). "On this computer" means ViewCode's own engines: built-in dictation wins
  the tile while it is on, because it owns the composer's microphone. Upstream's pickers stay under More.
- Deepgram is a ViewCode addition to upstream's cloud dictation providers (`CloudSpeechProvider`,
  `apps/server/src/speech/CloudSpeech.ts`). It transcribes only and is kept out of read aloud;
  its request shape was written without the live API (`CloudSpeech.viewcode.test.ts`).
- The speaker button reads one assistant message, the same one Copy copies:
  the final message of a settled response. Progress messages written mid-turn
  are never read, and the palette command picks the same message
  (`latestReadableReply` in `apps/web/src/lib/readAloud.logic.ts`).
- A saved voice names its engine (`ReadAloudVoice` in contracts `settings.ts`):
  the Web Speech system voice, or the natural voice, Kokoro-82M (Apache-2.0)
  through `kokoro-js` on ONNX Runtime's WASM backend in a module worker
  (`readAloudKokoro.worker.ts`). Null is the default, the natural voice's small
  tier. Voice and speed are client settings because voices are per device.
- The model is downloaded, never bundled: the q8/fp16/fp32 tiers are 92, 163
  and 326 MB, which would multiply the installer and every update. Only ONNX
  Runtime's WASM-only build ships (about 11 MB, aliased in `vite.config.ts`; the
  default WebGPU build is twice that), loaded from the app, never a CDN.
- The environment downloads the model, not the client
  (`apps/server/src/voiceModels/VoiceModelStore.ts`): GitHub release downloads
  send no CORS headers, and managed networks often block Hugging Face. It reads
  `manifest.json` from the `voice-models-v1` release (made by
  `.github/workflows/voice-models.yml`), falls back to Hugging Face per file,
  and checks every SHA-256. Clients load the files through a signed
  `voice-model` asset URL, so remote clients use their server's copy. The
  worker rewrites the hub URLs Transformers.js and kokoro-js (whose voice URLs
  are fixed) ask for to that URL, and keeps no browser copy.
- The natural voice never leaves silence: until its tier is downloaded, or if
  it fails, the system voice reads (the rest of) the reply and a notice beside
  the button says why. The first press starts the download; a failed one is
  retried from Settings, not on every press. Chunks are synthesized one ahead
  of playback (`playChunksAhead`), so a long reply starts after one chunk.
- Utterances stay under 250 characters: Chromium's `speechSynthesis` cuts off
  or stalls long ones, and drops events for utterances it garbage-collects, so
  the queue stays referenced until it ends.
- Speak mode (`speakMode`: off, summary, full; off by default) is a server
  setting, unlike voice and speed: in "summary" the server writes each
  completed turn's `spokenSummary` onto its final assistant message, so every
  client reads the same words and none generates its own. Checkpoint capture,
  where a run becomes `completed`, enqueues `spoken-summary.generate`
  (`orchestration-v2/ViewCodeSpokenSummary.ts`). It runs in its own outbox lane
  like titles, so a slow model never holds back the next turn, and a failure only
  leaves the field absent. The model is the cheap one of the provider instance
  that ran the turn (Haiku for an Opus turn, through the same account), else the
  title model. The summary is stripped of markdown and capped at 60 words in
  `provider-core/server/spokenSummary.ts`, because small models ignore format
  rules and a voice reads every symbol.
- The web client speaks from ChatView, so only a thread on screen is read
  (`hooks/useSpeakMode.ts`, `lib/speakMode.logic.ts`). A turn that had already
  finished when the thread was opened, or while speak mode was off, stays
  silent: opening a chat or turning speak mode on never reads an old reply.
  With speak mode off the thread is not even built for it, so streaming costs
  nothing.
- Mobile reads with the system voice (`expo-speech`, `apps/mobile/src/features/speech`).
  Speak mode speaks only a reply that settles while its thread is open and the app is
  in front: replies already there when the thread opens are never read, a summary is
  read when it arrives after the turn, and leaving the thread or backgrounding the
  app stops speech. Android caps one utterance near 4,000 characters, so text is
  queued in chunks under that.

## Dictation (web and desktop)

- Mobile keeps its native recognizers. Web and desktop run Moonshine base
  (q8, MIT) in `lib/dictationModel.worker.ts` on the same Transformers.js and
  WASM-only ONNX Runtime as read aloud. Moonshine was chosen over Whisper
  base.en because its cost follows the clip's length; Whisper pads every clip
  to 30 s, which makes re-reading a growing utterance several times a second
  too slow on a laptop CPU.
- Delivery is read aloud's: `VoiceModelStore` downloads the `dictation` model
  key from its own `dictation-models-v1` release (release assets are flat, and
  both models ship a `config.json`), verifies each SHA-256 and serves it through
  the `voice-model` asset. A dictation download never replaces a voice download.
  Its state is the optional `dictation` field of `VoiceModelsState`, so older
  clients ignore it and a missing field means the server can't serve dictation.
- Capture is an AudioWorklet that downsamples to 16 kHz itself (Firefox refuses
  to connect a microphone to a context at another rate) and posts 50 ms frames.
  The worklet is imported with `?worker&url` so it is bundled and served from
  the app's origin: the desktop renderer's script policy does not allow `blob:`.
- `DictationSegmenter` cuts frames into utterances on a noise-floor-relative
  energy threshold. Finished utterances are transcribed once; the open one is
  re-read every 600 ms of new audio, so words appear while speaking. Utterances
  split at 12 s, at their quietest recent frame, and `joinTranscript` rejoins
  the halves. One transcription is in flight at a time
  (`lib/dictationSession.ts`).
- Moonshine's pipeline caps output at 6 tokens per second of audio, rounded
  down, so a clip under a second would get none; the worker passes its own cap
  with a floor.
- One dictation runs app-wide; the composer that started it owns it, and
  changing draft or unmounting cancels it. Levels reach the waveform through
  `subscribeDictationLevels`, never React state.

## Thinking log

The web work log draws its steps on one rail with markers and file chips
(`components/chat/WorkLog.tsx`). Which marker and chips a step gets, how work
splits into steps, where the live step starts and whether a finished turn's
fold is open are shared client logic in
`@t3tools/client-runtime/work-log/thinking-log`. Mobile
(`apps/mobile/src/lib/threadActivity.ts`) applies the same step rules to its
activity rows (`workLogStepRunsBy`) but keeps its tool icons instead of the
rail, markers and chips.

- Work log rows are separate LegendList items, so no element can span the
  rail. Each row draws its own stretch from the row's `followsWorkLog` and
  `continuesWorkLog`; rows that share one item (an expanded group, a thought
  above the live step) set their ends with `WorkLogRail`. `isRowUnchanged`
  compares both flags, or a cached row keeps a stale rail end when a neighbour
  arrives.
- Steps, not tool calls, are rows: `workLogStepRuns` merges consecutive calls
  of one kind and gives each failure its own row, and only the call running
  now is the live row. Finished calls never hide inside it.
- The turn that just finished stays open (`keepLatestTurnOpen`). Closing it is
  recorded in `collapsedRunIds`, not by removing it from `expandedRunIds`,
  because find and citations also add to that set and must never close a turn.
  The next turn starting folds it, which removes a tall block above a list that
  is following the end. Legend then lands at the top of the chat and stops
  following, so `MessagesTimeline` holds a following reader at the end through
  that fold, the same way it does for a fold closed by hand.
- The rail stops short of each marker rather than hiding behind a filled
  backdrop: the timeline's background differs per theme and surface.
- There is no FLIP push for new steps. The timeline already follows the end
  with `maintainScrollAtEnd` (smooth while working); a transform push on the
  rows would fight it.
- Motion keys on liveness, not mounting: rows, chips and the finish mark
  animate only for work that is live (or a turn that ended in the last 3 s),
  because virtualization remounts history as it scrolls back into view.
- Spawned agents are steps on the rail, one row each (`SpawnedAgentLog.tsx`;
  mobile `thread-subagent-group.tsx`). Their live state comes from the lead's
  projection and agent control, never a subscription per child.
- Mobile reads v2 turn items through `viewCodeThread`'s activity adapter. An
  in-flight item must be a `tool.updated` activity: mobile drops v1's
  `tool.started` start notices, so that kind hid every running call and agent.
- `viewCodeThread` returns the same message and activity object for an unchanged
  source row, and the same list when no row changed: mobile's feed caches are keyed
  by them. A conversion that reads a new input outside its row must add that input
  to the row's cache entry in `viewcodeThread.ts`, or the row goes stale.
- A provider-native subagent's thread never gets a run of its own, so status
  read from the child's shell alone says Idle while the lead runs it. The
  lead's shell lists the agents it is running (`runningSubagentThreadIds`),
  and `resolveEffectiveAgentStatus` in `client-runtime/state/childAgents.ts`
  reads that before the child's own run. Every surface that shows an agent's
  status (rail, Active agents bar, sidebar, mobile Home and agents strip) reads
  that record, and the sidebar times such an agent from its thread's creation.
  Such an agent has nothing of its own to stop: only Stop all, which stops the
  lead, applies.
- A Claude subagent that ends with SubagentHandback (`handback: "send"`) leaves
  only a pointer in its `task_notification` summary and Agent tool result ("This
  agent's report was delivered to you as a message from …"). The report rides
  beside it (`handback_report` / `handbackReport`); `ClaudeAdapter` takes the
  result from there, so no client has to recognise the pointer.

## Multi-surface and product policy

All clients share protocol 2. Web and desktop use the same native client state;
mobile keeps ViewCode's shell: its screens, navigation and thread model
(`viewcodeThread`/`viewcodeThreadAtoms`), adapting contracts and commands.
Upstream's settings pages (providers, tools, sharing, environments, usage sources) open
inside ViewCode's Settings sheet; `settingsNavigation.viewcode.test.ts` fails when a page
opened by name is not mounted there. Mobile Home has no thread groups.
Upstream mobile modules that do not depend on that model (voice input session,
i18n, theme helpers, `components/ui` previews) are taken as they are. ViewCode's
composers keep the dictation toolbar upstream replaced, as
`voice-input/viewcodeDictationControls.tsx` over upstream's voice session; the
edge pill returns to the dictating thread through upstream's target `open`, and
shows a still mic instead of the live waveform so it does not repaint each
frame. Upstream removed the module-level `m` from `i18n/messages.ts` on web and
mobile; ViewCode re-exports gt-i18n's `m` there for code outside React. The
upstream mobile navigation redesign, iPad columns, tab bar, Enriched Markdown,
native segmented controls and offline PR redesign are intentionally excluded.
The mobile React Compiler remains off through `upstreamMobileCompiler`; the
upstream coverage/lint ratchet is retained behind that policy until the existing
ViewCode screens are validated for compiler adoption. Android foldable/rail and
layout changes stay excluded with the navigation redesign.

Mobile Home and the web sidebar draw a lead with its agents, so they cannot read
upstream's `navigationThreadShellsAtom`, which leaves agents out. Both read one
list, `createListedThreadShellsAtom` (`viewcodeThreadAtoms.ts`): the hidden-tag
and moved-copy rules with agents kept. Two rules differ from upstream there. A
child whose parent is not loaded (a task from a computer that is not connected,
an agent still working under an archived lead) is listed unless its own tags
hide it; upstream hides every such child while any tag is hidden. A moved chat's
copy takes its finished agents and side chats out of the list with it, since
they stayed on the source computer and would each list as a chat; one still
working or waiting on the user stays. A task delegated from a chat on another
computer nests under that chat while it is listed (`parentKeyLookup` in
`homeFolderList.ts`, web's `delegatedUnderParent`). Move up and down step past
the lead the folder shows next in the same group (`moveNeighbors`): the saved
order spans every folder and Needs you is not part of it. A moved thread's
notice is upstream's `ThreadHandoffCard`, mounted above the composer; mobile has
no menu item that starts a move.

A delegated agent's wake is a report row on mobile only when it is a result: a
question wake shares the source kind with outcome `updated` and stays a notice
(`reportedTaskIds`, as the server's `isDelegatedResultItem`). Report headers are
matched to the wake's task ids, so a line of the child's own text is never
rewritten.

"Needs you" has one definition, `packages/shared/src/threadNeedsYou.ts`: a pending
approval or question, never a failure or a ready plan. Thread shells, sidebar and
rail counts, mobile Home, phone notifications and MCP `needsYou` all call it.
Count a thread's own need; a lead shows its blocked agents' need without counting
them again. The web Inbox group of that name is a place in the list, not that
definition: it also holds a failure the user has not opened yet.

Remote use is a first-class path. Do not bake origins into Vite bundles.
Pairing links are credentials: never consume the owner's link while testing or
publish it in logs/reports.

T3 Code Wrapped (its page, palette entry, `/wrapped` and phone entry), Doctor/triage and
their suggestions, Settings command installation, Nightly/Discord/beta
notices, T3 Connect promotions and anonymous-usage onboarding copy stay hidden.
Database cleanup is documented as a deliberate manual task, not an automatic
upgrade side effect.

IT's machine-wide policy (`packages/shared/src/viewcodeAdminPolicy.ts`, user
guide: [company policy](../user/install.md#company-policy)) blocks providers and
Tailscale. Each process reads it once through `AdminPolicyRef`, and nothing a user
controls (settings, project overrides, environment variables) may relax it. The
macOS managed-preferences plist is decoded in-process on purpose: a startup spawn
of `plutil` or `defaults` is the kind of launch endpoint security on managed Macs
flags. Settings, the instance registry and launch gate, provider installation
probes and account switching each check it; a new provider path must too.

Anonymous analytics send nothing: upstream's collector is not a default here, so an
operator has to name one in `T3CODE_TELEMETRY_HOST`, and upstream's tier then applies. Native CLI self-update
and background-service installation stay behind `nativeCliManagedRuntime` until
ViewCode has its own release source. Upstream's managed runtime resolver downloads
T3 binaries, so enabling that path would replace the fork. Manual npm guidance
uses the optional installation package identity and preserves `viewcode-app`.

- **Plain names are UI only.** The composer says In my folder / In a separate copy (`BranchToolbar.logic.ts`) and Ask me first / Edit freely / Ask when unsure / Never ask (`chat/runtimeModeConfig.ts`, mobile option lists, `contractLabels.ts`). Ids, settings, MCP text, server messages and `packages/contracts` keep worktree/checkout and Supervised/Auto-accept edits/Auto/Full access: do not rename those, models and saved data read them.
- **Scheduling from the composer saves through `upsertScheduledTask`, the Settings form's command.** The clock (`chat/ComposerScheduleButton.tsx`) leaves the typed text in place, since nothing was sent. The form folds
  all but prompt, schedule and project under More and names a task from its prompt; `draftUsesMoreFields` opens More for a task that uses what it hides. Outside callers open the form through `scheduledTaskCreateRequest.ts`.

## Traps (things that cost hours)

- **Upstream merges drop ViewCode fixes without a conflict** when upstream
  rewrites or deletes the file a fix lived in, and a ViewCode case inside an
  upstream test file goes with it: `58e4b0a77` lost the 1 MiB catalog guard in
  `ws.ts` together with `server.test.ts`. Guard ViewCode behaviour in
  upstream-owned code with a `*.viewcode.test.ts(x)` beside it, which upstream
  never has, and merge by [the procedure](../operations/upstream-merge.md). A guard
  covers a function, not its call sites: wiring in a rewritten upstream file still
  needs the review the merge check lists.

- **Running as root in a sandbox:** Claude refuses `bypassPermissions` as root;
  start the isolated test server with `IS_SANDBOX=1` when that sandbox requires it.
  Treat root/platform-only failures separately from product defects.
- **No IPv6 in some sandboxes:** port probing treats `EAFNOSUPPORT` as
  available (`packages/shared/src/Net.ts`).
- **Stale Electron processes** from earlier test runs keep the profile's
  IndexedDB `LOCK`; the renderer then never opens its WebSocket and shows
  "Still connecting". Inspect holders without killing by a name/path pattern. Stop only a PID
  captured when starting your own process, or follow AGENTS.md's confirmed-port rule. A killed backend may be respawned by a surviving main process.
- **The desktop renderer uses a hash router** (`t3code://app/#/settings/…`);
  `history.pushState` does nothing there.
- **Turning on network access relaunches Electron**, so Playwright loses its
  handle; refresh the approved native test handle against the same isolated home.
- **Playwright's Electron launch adds `--inspect`/`--remote-debugging-port`
  listeners**; don't count them as app ports.
- **`apps/server/src/cli/triagePrompt.ts` must stay byte-identical** to
  `.github/triage/PLAYBOOK.md`; don't rebrand one without the other.
- **Effect lint** prefers `Effect.filterOrElse` over `flatMap` with an identity
  branch, and `DateTime` over `new Date()`.
- **The production CSS minifier rewrites a nameless `animation` shorthand to
  `animation: none`**, silently dropping duration and fill mode; dev (unminified)
  looks fine. Use longhands (`animation-duration`, …) in `viewcode-theme.css`,
  and check animations against a production build (`vp build`, then run the
  server without `--dev-url` so it serves `apps/web/dist`).
- **Markdown link schemes are allowed in more than one place.** Web
  `ChatMarkdown.tsx` keeps its own sanitize schema and URL transform rather than
  `@t3tools/shared/markdownPipeline`'s, and the mobile feed reads
  `modules/t3-markdown-text/src/markdownLinks.ts`, not `src/lib/markdownLinks.ts`.
  An app scheme such as `t3-thread:` must be allowed in each, or its links render
  dead with no error.
- **tailwind-merge** drops one of two background images in `cn(...)`; keep
  sparkle/gradient classes out of `cn()`.
- **A native Claude fork reads the whole parent transcript at once.** Node
  refuses files over 2 GiB, and the SDK reports that as `Session … not found in
  project directory`. Screenshot-heavy threads get there (one measured 5.6 GB,
  mostly images). `ProviderTurnStartService` therefore falls back to a fresh
  session with the source as portable, text-only context whenever a native fork
  fails, instead of failing every turn of the fork.
- **A page's JS dialog is a native sheet over the main window**, and it pulls the
  app to the front. Browser tabs set `safeDialogs=true` so a looping `alert` can be
  stopped from its second dialog; the tick lasts for that tab's WebContents and the
  page then reloads at full speed until the tab is closed. `disableDialogs=true`
  would make `confirm()` silently return `false` in any app being tested. CDP cannot
  replace this: on Electron 44, `Page.enable` does not suppress the sheet, and
  `Page.handleJavaScriptDialog` left it flashing and still blocking clicks.

## Running and verifying locally

Use `vp i`, focused `vp test run <files>`, and targeted checks as described in
`AGENTS.md`. A worktree's gitignored `.t3` is the default isolated development
home; an explicit `--base-dir` must always name disposable copied state. Never
start a development server on live userdata or the recovery backup. Native
receipts and worker drains establish completion; do not replace them with sleeps.

## Port forwarding asks nothing in the background

Upstream asks the desktop app whether a remote environment is this same computer
(`sharesLoopback`) as soon as a chat on it is shown, and again every 30 seconds while the answer
is unknown. Over the relay the answer is always unknown, and a Windows desktop app closed within
a second of each probe, six times out of six in the host's trace. ViewCode's web client never
asks: the forward button shows for every tunnelled environment, and starting a forward is what
reports "this computer" (`isSameMachineForward` in `apps/web/src/state/portForwards.ts`), after
which the page opens directly. Why the probe closes that app is not known; it did not reproduce
on a Windows runner with the packaged Electron.
