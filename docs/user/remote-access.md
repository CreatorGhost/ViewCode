# Remote access

Connect a phone, browser, or another desktop app to ViewCode running on a different
machine. That machine must stay running and reachable while you work.

## Connect another computer

To work on one computer from ViewCode on another, use **Connect device**
(rail, sidebar footer or command palette) on both:

1. On the computer you want to reach: **Connect device → This computer**. Pick **Anywhere · Quick connect** (no restart, works
   across networks; see [Quick connect](#quick-connect)), **Same Wi-Fi** (choose
   **Turn on and restart** if asked) or **Tailscale**, then **Copy link**.
2. On the computer you are sitting at: **Connect device → Another computer**, paste the link and choose **Connect**. **Add computer…** in
   the sidebar's environment filter opens the same step.

Each link works once for five minutes. The other computer's projects and chats then
appear in the sidebar. If your organization's policy forbids remote clients, the
dialog shows that instead of **Turn on and restart**. The manual path still works:
create a pairing link in **Settings → Sharing & access** and add it under
**Settings → Environments** ([details](#pair-over-a-lan-or-private-network)).

## Connect your phone

Use a ViewCode mobile build that speaks the same protocol as your server.
See [ViewCode Android app](./android-app.md) for Android installation.
Your phone needs no account. On the computer, choose **Connect device** (rail,
sidebar footer, command palette, or the top of **Settings → Environments**), choose
**Phone**, pick how the phone will reach it, and scan the code from the
app's **Add environment**.

- **Anywhere · Quick connect.** The recommended way to reach the computer over the
  internet, including on networks where tunnels are blocked. See
  [Quick connect](#quick-connect).
- **Same Wi-Fi.** Choose **Turn on and restart** if asked; ViewCode restarts once
  and reopens on the code. Works only on the same network.
- **Anywhere · Tailscale.** Shown only when Tailscale is installed on this computer.
  **Turn on Tailscale** enables Tailscale HTTPS and restarts once. Works wherever your
  phone is on your tailnet; phones still have to pair. To have the desktop app turn
  Tailscale HTTPS on by itself at launch whenever Tailscale is signed in, turn on
  **Turn on Tailscale phone access at launch** in **Settings → Environments**.

Each code works once for five minutes; choose **New code** for another phone. Keep
the computer awake and ViewCode running. **Turn off local network access** in the
dialog restarts ViewCode with no network port again. Phones you already paired
stay listed under **Settings → Sharing & access → Clients**, where you can
revoke them.

## Quick connect

Quick connect lets your phone reach this computer over the internet without a
tunnel or an open port. ViewCode connects **out** to a small relay that runs on
your own Cloudflare account, and the phone reaches the computer through it. It
uses ordinary HTTPS to a `workers.dev` address, so it usually works on corporate
networks that block tunnels. You pair once; the phone keeps the same address and
reconnects on its own.

Set it up once from the app: open **Connect device → Phone → Anywhere → Quick connect**
(or **Set up** next to Quick connect in **Settings → Environments**) and choose
**Connect with Cloudflare**.

- **Account.** You need a Cloudflare account; the free plan is enough. If you
  don't have one, choose **Create one free**, sign up, then come back and choose
  **Connect with Cloudflare** again. ViewCode never creates accounts or shares
  one between people.
- **Sign in.** A Cloudflare page opens (on the desktop app) with a code shown in
  ViewCode. Check that the codes match and approve. If no page opened, use the
  link and code shown. Setup then continues on its own.
- **Several accounts.** If your sign-in reaches more than one Cloudflare
  account, ViewCode asks which one should hold the relay and keeps using it for
  redeploys and removal.
- **workers.dev address.** A new Cloudflare account has no `workers.dev`
  address yet. ViewCode creates a free one for you (`viewcode-` and a few random
  characters). If that is not possible, ViewCode asks you to choose one under
  **Workers & Pages** instead and continues when you come back.
- **Node.js.** The desktop app needs nothing else: the first time, it gets
  Cloudflare's tools ready on its own (a Node.js 22 or newer you installed is
  used instead). With an npm installation, setup uses the Node.js that runs ViewCode; if
  it is missing, ViewCode says so and links to nodejs.org.

When the relay answers, the code for your phone appears; scan it with the ViewCode app. On some company networks a brand-new relay address is blocked for a few
minutes up to an hour. ViewCode then says it is waiting for the network; you can
close the dialog, and it connects on its own once the address is allowed.

The **⋯** menu on the Quick connect tab turns it off, redeploys the relay (the
secret is kept unless you choose **Redeploy with a new secret**), or removes it.
**Remove Quick connect** deletes the relay from your Cloudflare account and
forgets it on this computer; if Cloudflare can't be reached, you can remove it
from this computer only.

What can see your traffic: the relay is **not** end-to-end encrypted. The phone app does not add its own encryption, so your Cloudflare Worker sees the
requests it forwards, and so does any TLS-inspecting firewall between the
computer or phone and Cloudflare. Nobody else can connect: every request still
needs the phone to be paired with a code from this computer.

Check your company's policy on remote-access tools before using Quick connect on
a work computer.

### On a server with no screen

On a VPS, or any machine you only reach over SSH, start `viewcode serve` and then
run one command on that machine:

```sh
viewcode quick-connect
```

The first run sets up Quick connect. It prints a Cloudflare sign-in page and a
code; open the page on any device, check the code matches and approve. It then
prints a pairing code. Later runs only print a new pairing code. Scan it with the
phone app, or paste the pairing URL into **Add environment** on another computer.
Each code works once.

If your sign-in reaches more than one Cloudflare account, the command lists
them; run it again with `--account <id>`.

If the network's certificate is not trusted by the computer, ViewCode says so and
keeps trying. The desktop app already trusts the operating system's certificate
store; when running `npx viewcode-app` yourself, start it with
`NODE_OPTIONS=--use-system-ca`. More in the
[Quick connect runbook](../operations/viewcode-relay.md).

## Pair over a LAN or private network

Use direct pairing when the other device can reach the host's network address.

On a desktop host, [Connect device](#connect-your-phone) turns on network access
and shows a code (or, for [another computer](#connect-another-computer), a link).
To do it by hand for another desktop or a browser, open **Settings → Sharing &
access**, enable **Network access**, then create a pairing link using an
address the other device can reach. Changing network access restarts the
desktop app. You can turn it off in the same place.

With network access and Tailscale Serve off, the desktop app opens no network
port at all: its local server listens on a private socket that only your user
account can reach. That is also why `viewcode pair` reports that such a server cannot
be paired until network access is on.

For a command-line host, replace `<private-ip>` with the host's LAN or tailnet
address:

```bash
viewcode serve --host <private-ip>
```

If a server is already running, generate a fresh link without restarting it:

```bash
viewcode pair
```

Scan the QR code on your phone or paste the pairing URL into **Add environment**
in the receiving app. Connection settings are under **Settings → Environments**. A loopback address
such as `127.0.0.1` reaches only the device opening the link.

Pairing authorizes that device for future connections. Use a fresh one-time link
for each new device; you do not need the original token to reconnect. Links
created in Settings can only be copied from the client that created them while
its Connections page stays open. If you leave or reload that page, create
another link to share.

### Reach one machine several ways

A machine can have more than one route, such as LAN, Tailscale or Quick connect.
To add one, choose **Add route** in the machine's route list. Pairing the same machine again over another
address also adds a route instead of a second machine. A new route is placed by
speed, in that order. On web and desktop you can reorder routes at any time.

While connected through a paired address, ViewCode also learns the
machine's current LAN and Tailscale addresses and adds them as routes, so
pairing once over Tailscale or Quick connect is enough to use the
LAN at home. When the
machine's LAN address changes, for example after it joins another Wi-Fi network,
the learned route follows it. The machine must allow network access for its LAN
address to be learned. A learned route cannot be removed; it goes away with the route it was learned through, or when the machine stops
reporting that address.

ViewCode connects over the first route that answers. Away from home, a LAN
address that does not answer is checked briefly and skipped. It is only tried
again, after the other routes, if none of them connect. While connected over a
later route, ViewCode checks the earlier ones when your network changes, when you
return to the app, and every minute, and moves back as soon as one works.

On web and desktop, select the route count under the machine's name in
**Settings → Environments** to see its routes. Drag a route to change the order,
or remove it. On mobile, open the machine under **Settings → Environments** to
see its routes and the one in use, or remove one. Removing a route leaves other
ways to reach that machine saved.

On an untrusted network, turn off desktop **Network access**: a LAN route can use unencrypted HTTP.
On a trusted network, allow ViewCode through Windows Firewall if prompted.

### Balance new threads across machines

Auto balance is off by default. On web and desktop, enable it in
**Settings → Environments → Load balancing** to automatically choose a machine for
new threads in projects grouped across connected environments. The section
appears once two or more machines are switched on.
Each machine starts at **Normal**. Choose **Prefer** to favor it when it has CPU and
memory available, **Less often** to reduce its share, or **Manual only** to exclude
it from automatic selection. These are preferences, not fixed traffic percentages.
Preferences are saved separately in each client.

The composer checks eligible machines when choosing a draft's environment, then keeps
that choice stable. Choose **Auto balance** again to check current resources, or choose
a specific machine to override it. Choosing a branch or worktree also keeps the draft
on that machine. Existing threads stay where they started. If resource checks are
unavailable or all eligible machines are full, choose a machine manually to continue.
Mobile keeps its manual environment selection.

### Name your environments

Environments use their machine's name. To rename one on every device, choose **Rename…** from its
menu in **Settings → Environments**, run `viewcode environment name "Big Box"` on the host, or set
`"environmentName"` in its `userdata/settings.json`. Connected devices show the new name right away.

### T3 Connect

Builds configured with T3 Connect (see [T3 Connect setup](../operations/02_connect-setup.md)) also
offer **Anywhere · T3 Connect** in Connect device and **T3 Connect** in **Settings → Sharing &
access**. Sign in on the host and on your other devices with the same account, and every
environment on the account is added and connects by itself. Builds without it hide these options;
Quick connect, Same Wi-Fi and Tailscale do not need it. See
[T3 Connect troubleshooting](./t3-connect-troubleshooting.md).

Paired devices stay signed in while active; sessions unused for 30 days must re-pair.

Routes ViewCode finds for a machine you added through T3 Connect still sign in through T3 Connect, so they stop working if T3 Connect is unreachable. To make one independent, choose **Pair directly** on that route while you are connected through T3 Connect. The button appears only when the machine runs a ViewCode version that supports it; update the machine if you don't see it. The host then lists this device under **Sharing & access** like any paired device, and you can revoke it there. Signing out of T3 Connect, or switching accounts, removes these routes from the device.

#### Approve new devices

By default any device signed into your account can connect. Enable **Require approval for new devices** in **Settings → Sharing & access**. Approve the code within ten minutes from an existing device or run `t3 auth connect-device approve <code>` on the host.

#### More machines with T3 Chat

Free T3 Connect accounts can link up to **3 host machines** (phones and browsers don't count). Link a paid T3 Chat account from your account menu → **T3 Chat → Link T3 Chat** to raise the limit to **10** (Pro) or **100** (Premier).

### Tailscale HTTPS

Join both devices to a tailnet with [MagicDNS and HTTPS certificates](https://tailscale.com/docs/how-to/set-up-https-certificates) enabled (on Linux, grant [operator permission](https://tailscale.com/docs/reference/troubleshooting/linux/linux-operator-permission)).

- **Desktop**: Enable **Settings → Sharing & access → Tailscale HTTPS**. In WSL-only mode, sign in to Tailscale on Windows and keep WSL localhost forwarding enabled.
- **CLI**: Run `viewcode serve --tailscale-serve`, or create a pairing link over Tailscale HTTPS:

```bash
viewcode pair --tailscale
```

The pairing link uses an address such as `https://machine.tailnet.ts.net/`.
The mapping created by `pair --tailscale` persists across restarts. Remove its
default-port mapping with:

```bash
tailscale serve --https=443 off
```

If that port is already in use, choose another with
`--tailscale-serve-port`. See `viewcode pair --help` for other pairing options.

#### Turning Tailscale off

ViewCode runs the `tailscale` command only when you use a Tailscale feature: Tailscale
HTTPS, the Connect device Tailscale option, or opening a file in your editor over
Tailscale SSH from another machine. Where security software stops apps that run
Tailscale, turn off **Tailscale** in **Settings → Environments**, or start ViewCode with
`VIEWCODE_DISABLE_TAILSCALE=1` to turn it off for that computer whatever the setting
says. IT can block it for everyone with a [company policy](./install.md#company-policy).
Tailscale features then say they are off instead of running it.

### Machines that are often offline

ViewCode learns which machines stay online. A machine that is online less than 22 hours on most days, such as a laptop, counts as often offline after two days of use. While another machine is connected or connecting, mobile loads without waiting for it and does not report it as failing to connect. Load balancing picks it only when no other machine can take the thread, also while it is online. There is no setting.

### HTTPS web clients

A web client served over HTTPS needs an HTTPS endpoint for a remote server. A
pairing link does not make an unreachable backend reachable or convert HTTP to
HTTPS. For a plain HTTP LAN endpoint, use the direct URL from a browser that can
open it, or pair from the desktop app. Include `https://` when entering an HTTPS
address on mobile.

## SSH hosts

Install and start ViewCode yourself on the remote machine, then pair with its
reachable address. You can also forward its port with your usual SSH tools.
Provider CLIs and credentials belong on that host.

Automatic installation of the upstream managed SSH runtime is disabled in
ViewCode. To use desktop-managed SSH with a server you installed yourself, set
`T3CODE_DEV_REMOTE_T3_SERVER_ENTRY_PATH` in the desktop app's environment to that
server's absolute JavaScript entry path on the remote host, then restart the app.
The remote host also needs the supported Node.js version. Without an explicit
entry, use manual installation and direct pairing or your own SSH port forward.

## Browser on a remote environment

Browser tabs belong to the host environment so you and your agents share them from any device.

- **Streaming & local loading**: Web and mobile stream tabs from the host. In the desktop app, tabs you open for a remote environment load locally while routing `localhost` requests to the host over the **preview tunnel** (so element picker and annotations work locally).
- **Port forwarding (desktop)**: Forward any remote host port to your local `localhost` via the thread's **Servers** list or **Forwarded ports** in the command palette (`Cmd/Ctrl-click` forwards and opens in your browser).
- **Open on this device (mobile)**: Tap **Open on this device** on a streamed `localhost` tab or long-press a `localhost` link in chat for native touch scrolling.
- **Disable preview tunnel**: Turn off **Settings → Sharing & access → Preview tunnel** on the host (or via [managed policy](./managed-policy.md#other-capabilities)) to disable port forwarding and **Open on this device** (streamed tabs continue working).
- **Take control**: Click **Take control** before typing into an agent's tab, and release control when done.
- **Local servers**: ViewCode lists listening ports from your terminals and agents as `http://localhost:<port>` (set a script's **Preview URL** for HTTPS or subpaths). Disable discovery with `T3CODE_PORT_DISCOVERY=0`.

While you have control, the tab works with your device: text the page copies or
cuts goes to your clipboard, a file picker on the page opens your device's
picker, and a finished download is offered for you to save. Popups such as
sign-in windows open as their own tabs. Downloads stay on the host until the
tab closes. Audio does not play on your device.

On a phone, tap the floating preview's corner dot to show its controls, then
**Pop into separate window** to keep watching in picture-in-picture over other
apps.

### Browser host setup

The first server browser tab downloads ~120 MB headless Chromium (shared with [HTML renders](./html-renders.md)). On Ubuntu 23.10+ or minimal Linux containers, run the one-time setup command on the host:

```sh
sudo viewcode browser setup
```

The server shows the exact line for how you started it, such as
`sudo npx viewcode-app browser setup`, and keeps your `PATH` when Node is installed only
for your user. For a bundled desktop build, it can name the full path of its own server
entry instead. It allows Chrome's sandbox with an AppArmor profile and installs
any missing libraries with apt. It is safe to run again. Without `sudo`, it
only reports what it would change.

Never run the ViewCode server as root (Chrome's sandbox rejects root); if sandboxing is impossible on your host, set `T3CODE_SERVER_BROWSER_SANDBOX=0` in the server environment and restart.

## Link another environment

Link two ViewCode machines so agents on one can launch, message, delegate to, and manage threads on the other.

1. On the source machine, open **Settings → Environments → Linked environments → Link** (or drag from one machine's `+` to another on the Environments map, or run `t3 environment link <address> --pairing-code <code> --access <mode>`). Use **Link several…** or `--from <file>` for batch linking. Update both machines first: older versions refuse links unless **Settings → Labs → Linked environments** is on (or `"linkedEnvironmentsEnabled": true` in `userdata/settings.json`).
2. Links are one-way (tick **Also link … back** for two-way) and do not chain. Links expire after 30 days of inactivity and can be revoked in **Settings → Sharing & access** or **Forget**.

- **Access boundary**: Agents never get more permissions on the target than the link's access level or their own thread mode. Below Never ask, linked agents can only modify threads they started and skip project setup scripts.
- **Delegation**: Agents can target a linked machine with `delegate_task`, or ask you to link an unlinked machine via an in-thread approval card.

### Read a linked machine's threads

Open a delegated task or thread link on a linked machine to follow it live (read-only) in the right panel without pairing your client directly. Click **Connect to interact** to pair and take action (one-click if the link has Never ask and you can manage access). Files, images, and HTML renders stay on the remote machine until you connect directly.

### Continue a thread on another machine

Update both machines. Finish or stop subagents. On an idle thread choose **Move to another computer** from the menu, pick the computer's tile and confirm. The mobile app has no menu item for it: there a move starts from the card an agent shows when it asks to move, or from **Move** on Home's busy-computer notice. **Add a computer** connects one that is not listed. Choose **Add project and move** to clone a missing project.

On web and desktop, a computer you are connected to but have not linked asks once: **Allow and move** links this machine to it at **Ask me first**, the lowest access a move works over, then moves the chat. For any other access level, link it under **Linked environments** first.

The original becomes read-only. Recent messages travel with the thread. Recreate scheduled tasks on the destination.

- **Git** needs a commit. A new worktree receives unpushed commits, edits and new files. Ignored files stay behind. Push first for transfers over 50 MB. An already checked-out branch gives you a detached checkout. A divergent destination branch can block the move.
- Commit and push submodule edits and changed Git LFS content first. Commit parent gitlink changes or avoid **Skip** on the destination. Stage LFS renames, copies and deletions. LFS files arrive as pointers and need Git LFS and a trusted endpoint. LFS inside submodules can't move.
- **No project** allows 10,000 entries and 50 MiB. Ignored files, `.env` variants and `node_modules` stay behind. Links, nested repositories, special files and incompatible names can block transfer.
- Subagent threads stay behind. Check the report for leftover work and `t3code/moved/…` branches. If limited by the link, open the destination and choose **Make it a normal thread** to lift those restrictions.

## Manage or revoke access

Manage pairing links and active client sessions in **Settings → Sharing & access** or via `viewcode auth --help`.

- **Deregister from T3 Connect**: Open your account menu → **T3 Connect → Deregister** (or `t3 connect unlink` / `t3 connect logout` on CLI hosts). Idle tunnels are automatically cleaned up after 5–10 minutes offline and recreated on reconnect (hosts on older versions offline for 7+ days need an update first).
- Treat pairing URLs and codes as passwords—never paste them into logs or screenshots.

To restrict a client's permissions, pair it with one or more `--scope` options:

```sh
npx viewcode-app pair --scope orchestration:read --scope relay:read
```

The selected scopes replace the default permissions. The same option works with
`npx viewcode-app auth pairing create` and `npx viewcode-app auth session issue`; each command's
`--help` lists the available scopes. Without `--scope`, pairing tokens and issued
bearer sessions get every permission, including managing access.
A terminal or a full-access agent on the host can reach those as well, so a
client that should not manage access also needs to go without `terminal:operate`
and `orchestration:operate`.

To change an existing client's permissions, create a fresh pairing link with the
scopes it needs. In a browser opened directly on the environment, open that link
to replace the browser's current grant. For mobile or a saved remote environment
in web or desktop, use **Add Environment** with the fresh link or code; pairing
the same environment replaces its saved grant. Reconnecting alone does not change
permissions.

Grouping checkouts does not combine their permissions. Shared project settings
require `orchestration:operate` on every member environment; actions on one
checkout use that checkout's permissions.

`source-control:write` covers direct Git and pull request changes made from the
client: pushing, switching or creating branches, cloning, and removing
worktrees. It does not restrict what a task does. Starting a task in a new
worktree still creates that branch and worktree with `orchestration:operate`,
and the agent it runs can use Git however the environment allows.

Settings changes, provider management, environment maintenance and access management
can each be granted separately. New
pairings without `--scope` include all of them. Existing clients keep the
permissions they paired with and can stay connected after an update, but newly
separated features may require pairing again with the permissions they need.
Older clients may show controls that the server denies. Create a fresh pairing
link to change a client's permissions.

`filesystem:read` allows browsing host files, opening workspace files, and viewing
local changes. Add `filesystem:write` to allow editing files or saving plans to
the workspace. These scopes control direct file access from the client.

Treat pairing URLs and authorization codes as passwords. Do not include them in
screenshots, logs, or bug reports.

If a connection fails, check the host is awake, the server is running, and the
other device can reach the paired address. Check the date and time on both devices.
For server version warnings, follow [Updating ViewCode](./updating.md).

## Guest links

Enable **Settings → Labs → Guest links** and T3 Connect on the online host. Choose **Share with guest** in the thread menu. The link works in one browser for 24 hours without sign-in.

**Guests see messages, files, reasoning and command output.** They can't browse the workspace or answer approvals. Review each proposed message and attachment before choosing **Send** (runs with the thread's permissions) or **Dismiss**. Choose **Stop sharing** in the thread or **Settings → Sharing & access → Shared threads** to revoke.

## Keep agents running when you close the window

Closing the desktop app's last window stops its local server. On Windows and Linux with a system tray, turn on **Settings → Labs → Keep running in tray** to close the window and leave agents running.

## Desktop app as a remote only

If a computer should only drive work running elsewhere, turn off its local environment. In the
desktop app, open **Settings → Environments** and switch off **Local
environment**. ViewCode restarts without a local server: no local agents or terminals run, WSL
backends stay off, and other devices can no longer connect to this computer. Your projects,
history, and saved connections are kept, and you keep working through paired remote environments.

Switch **Local environment** back on in the same place to restart with your previous local
settings.

## Troubleshooting

See [T3 Connect troubleshooting](./t3-connect-troubleshooting.md) for step-by-step connection diagnostics, and [Outside agents](./outside-agents.md) for MCP connections.
