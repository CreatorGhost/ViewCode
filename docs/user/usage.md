# Usage and limits

Track token usage, cache hit rates, estimated API-equivalent costs, and pooled subscription quotas across all connected environments.

- **Open Usage**: Click **Usage** in the sidebar, press `mod+u` (web/desktop outside terminals), or pick **Usage** on mobile.
- **Quick shortcuts** (web/desktop on Usage): `C` (Cost), `T` (Tokens), `L` (Limits), `mod+Shift+1/2/3/4` (24h / 7d / 30d / 90d), `Esc` (back).

## Understand your usage

**Usage** combines Codex, Claude Code, Grok Build, OpenCode, Antigravity, Pi, Muse Code, and Cursor history from your connected
environments. It shows token use, cache savings, model breakdowns, and estimated API-equivalent
cost, split by token type and by speed. These estimates are not your subscription bill.
**Premium** is what Fast and Ultrafast requests cost above standard rates. Cost that cannot be
split, such as a provider-reported cost for a model without public rates, shows as **Other**.
Select a model under **Breakdown** to see its trend, cache hit rate, and cost per million tokens.

- **Usage access**: ViewCode reads an agent's local history only for agents you have turned on and allowed. The first time you open Usage, it asks which agents to include; change your answer per agent in **Settings → Providers → Usage access** (web/desktop). Grok Build, OpenCode Go, and Antigravity limits, Claude reset credits, and matching Claude limits to your account read the agent's sign-in, so they also wait for this permission.
- **Retention**: Servers keep scanned usage history for **92 days** by default (preserving Claude history after Claude's 30-day cleanup). Change `usageHistoryRetentionDays` in `<viewcode-home>/userdata/settings.json` (e.g. `365` or `"unlimited"`; views show up to 90 days).
- **Legacy Grok Build ACP**: Usage history stays visible for instances previously granted usage access.
- **Custom data directories**: Honors `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `GROK_HOME`, `PI_CODING_AGENT_DIR` / `PI_CODING_AGENT_SESSION_DIR`, `OPENCODE_DATA_DIR`, `ANTIGRAVITY_DATA_DIR`, and `XDG_DATA_HOME` (Muse). Use absolute or `~/` paths. Set `T3CODE_HOST_ID` to pin a container's host identity.
- **Exclusions**: Codex and Claude Code 2.0.63+ text-generation runs (titles, commits, PR text, review guides) are not included.

OpenCode reads its SQLite database and older JSON history. Antigravity reads local conversation
databases, including ViewCode-managed profiles. Set `OPENCODE_DATA_DIR` or `ANTIGRAVITY_DATA_DIR` on the
server to read a different data directory; comma-separated paths read multiple directories.

Cursor reads account usage from Cursor's dashboard API using the CLI login saved on the server.
This includes headless ViewCode sessions and desktop usage across machines; the same account counts
once across connected environments. Without an accessible CLI login, ViewCode shows a
notice instead of incomplete local totals. ViewCode does not estimate missing tokens from conversation text.
On macOS, choose **Enable Cursor usage** on Usage, or **Enable** on the dimmed Cursor ring marked
**Off** in the side rail, to allow ViewCode to read your existing CLI login from Keychain. You can turn it off in **Settings → Providers → Usage providers**. macOS may ask
you to allow access on the server Mac.

If recent work is missing or a new model shows no cost, refresh to rescan session history and
update model pricing.

## Read usage from the CLI

Run these commands on the machine hosting your ViewCode server. Each prints one JSON object for the running local environment. Use `--base-dir /path/to/home` or `T3CODE_HOME` to select another local server.

```sh
viewcode usage limits
viewcode usage tokens
viewcode usage cost --since 2026-09-01 --until 2026-09-26
```

`limits` reads cached quotas, counts duplicate accounts once, and reports remaining percentages, reset times, and when each account was checked. HTTP quotas appear under `quotaSources`. Check `notices` for failed readings. The command never refreshes providers or spends reset credits.

Dates are inclusive UTC. Check `unpricedRecords` for missing prices and `accessRequests` for providers awaiting permission.

## Custom model prices and filtering

On web or desktop, open the environment dropdown on **Usage**, then choose **Model prices** to add,
edit, or reset a model's estimated price. **Apply to** starts with your current Usage filter;
choose all environments or select individual destinations. Enter the exact model ID and USD
rates per million input and output tokens. You can enter any model ID, including models
without public pricing. When a model on **Usage** has no known price, select it under
**Breakdown** and choose **Set price** to open this table with that model added.

Cache read and cache write rates are optional and use the input rate when blank. Enter `0` for
tokens that are free. Saved prices replace automatic pricing for all of that environment's
history and are shared with clients connected to it. When environments have different prices,
cells show **Mixed**. Edit rates directly in the table, then choose **Save changes** to apply all
edited rows. Untouched cells keep each environment's rate. Select one environment to inspect its
prices. **Reset to automatic** marks a model's override for removal when you save; you can undo
it before saving.

To count one model as another, such as a preview model under its released name, enter the target
model ID under **Map to**. The mapped model no longer appears on **Usage**: its tokens and cost
move to the target model and use the target's price. Clear **Map to** or reset the row to show
the model on its own again.

Each destination reports whether the change saved. Offline or unavailable environments are
marked **Not saved**. Reconnect them and choose **Retry failed saves** to finish the same change
without writing again to environments that already saved. Changes are not queued after you close
the dialog.

To leave models out of Usage, add `usageModelFilter` to `<viewcode-home>/userdata/settings.json` (applied before **Map to**):

```json
{
  "usageModelFilter": {
    "include": [{ "provider": "claude", "model": "orbit-1" }, { "model": "orbit-2" }],
    "exclude": [{ "model": "drift-9" }]
  }
}
```

## Subscription limits

**Usage → Limits** pools every subscription account it can see per provider, so with several Codex
or Claude accounts across your environments and hubs you read one number per window rather than a
list. Each window card shows how much of the pool is left and a bar with one segment per account,
kept in the same column across windows. Accounts are ordered by their 5-hour reset, soonest
first, or by the first available window when no account reports a 5-hour limit. A gap means the
account does not report that window. When the provider reports reset times, the card also says
when the next reset lands and how much it hands back. The hatched
part of a segment is what that reset restores. Tap a segment or account row for the account's plan,
where it is signed in, and its reset time. On web, you can hover too. Codex and Claude accounts
with banked reset credits show a ticket count and the **Use reset** action in the account details.
On a macOS server, Claude keeps its login in the Keychain: turn on **Claude account usage** in
**Settings → Providers → Usage providers** (or **Turn on** in the account details on the phone) to
see and use banked resets. macOS may ask you to allow access on the server Mac. This works only
with Claude's default config directory. On narrow screens, numbered rows below
the bar show each account's quota, countdown, and credits. Tap a row to open its details.

The same account signed in on more than one environment, or reported by a hub as well, counts once.
Filter with the environment dropdown to see what a single machine has.

Opening Limits checks the selected connected environments automatically. Each client waits at
least five minutes between automatic checks of an environment, including after a failed check.
If a window still looks stale, refresh Limits to re-check every provider and hub.

Pick `/usage-limits` from the composer's command menu, or send it as a message, to check the
current model's limits without leaving the conversation. The result opens above the composer and
closes when you dismiss it or send your next message. It uses the same snapshot as **Usage → Limits**, so it does not run the agent or refresh
anything. The command is offered only for providers that appear under **Usage → Limits**.

OpenCode Go reports its session, weekly, and monthly allowance when OpenCode runs locally in
the environment. ViewCode cannot report limits for external OpenCode servers because their credentials
belong to the remote server. Limits need an OpenCode Go API key. A Console sign-in alone
does not report them. Add your Go API key as `OPENCODE_API_KEY` in the OpenCode instance's
**Environment variables**, then refresh provider status. Cursor reports
its monthly allowance, including separate Auto and API usage, using the CLI login or
`CURSOR_AUTH_TOKEN`. On macOS, this includes the default Keychain login after you enable Cursor
usage. Keychain login is used for limits only with Cursor's default API endpoint. If you configure
a custom Cursor endpoint, use an explicit token or file-based CLI login for limits.

Grok reports the remaining subscription allowance and reset time for its current billing period
after signing in with `grok login`. Explicit `XAI_API_KEY` connections and custom authentication
or endpoint configurations do not report subscription limits.

API-key accounts may not report subscription limits. This also applies to Claude connections
using a proxy through `ANTHROPIC_AUTH_TOKEN`.

Turn on **Settings → Appearance → Thread details → Usage limits** (web/desktop) to show the
current model's limits on the thread details card. Drag the grip at an item's left edge to move it.

OpenCode 2 servers with usage reporting show Go allowances and Console budgets for the connected
workspace. Antigravity Google sign-ins report the Gemini and Claude/GPT 5-hour and weekly limits
through `agy usage`, which needs Antigravity 1.5.22 or newer; the same Google account is not matched
across environments. Muse Code reports session and weekly limits after running in a thread (not
persisted across restarts).

## Resume after a limit resets

When a provider's usage limit stops a thread, the thread shows when work will continue, for
example "Out of usage · resumes automatically at 6:01 AM" or "… tomorrow at 9:00 AM". ViewCode
continues the thread with "The usage limit has reset. Continue exactly where you left off and
finish the task." about a minute after the limit resets, even if you are away. Choose **Cancel**
to stop the wait or **Resume now** to try immediately. Typing in the thread or switching its
model also cancels the wait. If the provider is still limited, ViewCode tries once more from the
new reset time and then stops.

ViewCode takes the reset time from the provider's own limit signal during the turn when it sends
one, else from the error message, else from the most-used usage window if that is nearly spent.
When it cannot tell, the thread says so and nothing is scheduled: send a message to continue.

If you are in another thread or another app, ViewCode sends a desktop notification instead of a
"Thread failed" one: "Usage limit reached. Continuing at 3:31 PM." It follows your
notification setting.

Child agents are left to their lead. The lead is told when the child's provider resets, and
again when it is back; messages sent to the child in the meantime wait and are delivered then.
The lead decides whether to continue the child. A lead on another provider is woken by that
message, so it does not need to poll.

Turn this off with **Resume automatically after usage limits reset** in **Settings → General**;
the reset time is still shown. On the desktop app, **Keep the computer awake until then** stops
the computer from sleeping while a resume is waiting. The screen can still turn off. ViewCode
cannot wake a sleeping computer, so it must stay on, and a closed laptop lid may still put it to
sleep. Waiting resumes survive a restart of the app.

## Connect a CLIProxyAPI hub

Open **Settings → Providers → Usage providers → Add hub**, choose the environment, and enter the hub URL and management key. Pools Codex, Claude, and Grok accounts under **Usage → Limits** (including Codex **Use reset**). Configure the provider's endpoint to the same URL if you want threads to display that hub's limits.

## Connect an HTTP quota source

Open **Settings → Providers → Usage providers → Add HTTP source** with a GET endpoint (and optional bearer token) returning:

```json
{
  "version": 1,
  "accounts": [
    {
      "id": "primary",
      "label": "My coding plan",
      "providerInstanceId": "work-codex",
      "windows": [
        {
          "id": "monthly",
          "kind": "monthly",
          "label": "Monthly budget",
          "usedPercent": 35,
          "resetsAt": "2026-12-01T00:00:00Z"
        }
      ]
    }
  ]
}
```

`kind` is `session`, `weekly`, `monthly`, or `other`. Setting `providerInstanceId` binds the quota windows to that instance's thread details card.

## Usage widget

Add **Subscription usage** from your iOS or Android widget gallery to see the remaining quota of
every provider that reports limits, such as Codex, Claude and Cursor. The widget keeps showing the
last reading with the time it was taken; tap it to open **Usage → Limits**, which also refreshes
it. A limit whose reset time has passed shows as full until the next reading. On iOS, use **Edit
Widget** to choose Session, Weekly, or both for Codex and Claude. On Android, resize the widget to
show more providers or more limits per provider.
