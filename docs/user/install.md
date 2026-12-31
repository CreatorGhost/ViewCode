# Install ViewCode

ViewCode runs coding agents on your computer and lets you control them from its
desktop, web, or mobile app. Set up the machine where the agents will work first.
You need an installed, authenticated provider before starting a thread; you can
configure providers after opening ViewCode.

## ViewCode from npm

Use Node.js 24.13.1 or newer:

```sh
npm install -g viewcode-app
viewcode
```

`viewcode` starts the server and opens ViewCode in your browser. To try it without
a global install, run `npx viewcode-app@latest`.

If a new terminal cannot find `viewcode`, check `node --version` and the global
npm binary directory on your `PATH`. With nvm, choose an installed default, such
as `nvm alias default 24`.

On a company network that inspects TLS, add `export NODE_OPTIONS=--use-system-ca`
to your shell profile so Node trusts the certificates your company installed.
Enable only providers and remote-access tools your company allows. A
[company policy](#company-policy) takes precedence over choices made during setup
or in a project.

## Command line

| Task                                         | Command                              |
| -------------------------------------------- | ------------------------------------ |
| Start the server and open the web app        | `viewcode`                           |
| Start without opening a browser              | `viewcode serve`                     |
| Create a pairing link for a reachable server | `viewcode pair`                      |
| Set up Quick connect and print a phone code  | `viewcode quick-connect`             |
| Show available commands                      | `viewcode --help`                    |
| Update the npm installation                  | `npm install -g viewcode-app@latest` |
| Remove the npm installation                  | `npm uninstall -g viewcode-app`      |

To open a project from a terminal, use an explicit path such as
`viewcode ./my-project`. A bare directory name is accepted only if it already
exists. If a server is already running, connect to it instead of starting another
against the same data directory. Use `--base-dir <path>` for an independent home.
The default home is `~/.viewcode`; runtime state is under its `userdata` directory.
An existing installation configured with another home keeps that location.

ViewCode does not offer the upstream standalone runtime installer, managed service
installation or CLI self-update. npm updates are manual; see [Updating ViewCode](./updating.md).
Removing the npm package leaves your data directory intact.

## Desktop app

Use a ViewCode desktop release from the
[ViewCode repository](https://github.com/CreatorGhost/ViewCode/releases), or build
from its source. Upstream T3 Code installers and package-manager entries install
a separate application.

The newest build of the `dev` branch is always on the
[ViewCode dev build](https://github.com/CreatorGhost/ViewCode/releases/tag/viewcode-dev)
pre-release: a Mac DMG for Apple Silicon, a Windows installer and a Linux AppImage.
These builds are unsigned and never update themselves, so download again for a
newer one.

A macOS build that is not notarized, including one you built yourself, may be
blocked the first time. Right-click it in Applications and choose **Open**, or use
**Open Anyway** in **System Settings → Privacy & Security**. For builds that cannot
install updates themselves, download the replacement ViewCode build and replace
the app in Applications.

The command-line installation above is separate from the desktop app. ViewCode
keeps the upstream Settings action for installing its command hidden.

### Windows Subsystem for Linux

Choose a WSL distro in **Settings → Connections** to run agents and projects there.
Install provider CLIs inside that distro. The desktop app prepares its server
runtime there; the first launch after an app update can take longer.

### Open a project from a terminal

With the ViewCode desktop app already running on the same machine:

```sh
viewcode app
```

This opens a thread for the current directory, adding the project if needed.
Pass a path, such as `viewcode app ../my-project`, to open another directory.
A standalone server or an SSH session cannot open the local desktop app this way.

## Mobile app

Use a ViewCode mobile build that matches your server's orchestration protocol.
See [ViewCode Android app](./android-app.md) for Android build and installation.
Pair the phone with your server using [remote access](./remote-access.md).
The phone uses the server's provider installations and credentials. If the mobile app crashes on
launch, open **Settings → Diagnostics** on the next launch to copy recent startup crash reports.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

A provider that is missing or too old shows an icon beside its name. Select it to
see the reason and to install or update in place. One-click install covers the
providers that ship as npm packages (Claude, Codex, OpenCode, Pi and Command
Code) and needs `npm` on that machine; the others show the command to run.

| Provider       | Install and authenticate                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex          | [Connect with ChatGPT](./providers-codex.md#connect-a-chatgpt-account), or install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`.        |
| Claude         | Install [Claude Code](https://claude.com/product/claude-code), then run `claude auth login`.                                                                          |
| Grok Build     | Enable Grok Build (Cursor) and sign in in Settings, or set `CURSOR_API_KEY`. For its CLI runtime, install [Cursor CLI](https://cursor.com/cli) and run `agent login`. |
| Kiro           | Install [Kiro CLI](https://kiro.dev/docs/cli/), then run `kiro-cli login`.                                                                                            |
| fx             | Install [fx](https://fx.sh), then run `fx login`.                                                                                                                     |
| GitHub Copilot | Install the [Copilot CLI](./providers-copilot.md) (`npm install -g @github/copilot`), then sign in from the welcome screen or Settings.                               |
| ACP Registry   | Add other agents in **Settings → Providers → Add provider → Show more**.                                                                                              |
| OpenCode       | Install [OpenCode](https://opencode.ai), then run `opencode auth login`.                                                                                              |
| Antigravity    | Install and sign in with Google from ViewCode's provider settings.                                                                                                    |
| Command Code   | Install [Command Code](https://commandcode.ai) (`npm i -g command-code`), then run `cmd login`.                                                                       |
| Droid          | Install [Droid](https://docs.factory.ai/cli/getting-started/quickstart), then run `droid` and log in, or set `FACTORY_API_KEY`.                                       |
| Devin          | Install the [Devin CLI](https://docs.devin.ai/cli), then run `devin auth login`, or set `WINDSURF_API_KEY`.                                                           |
| Muse Code      | Install [Muse Code](https://dev.meta.ai/docs/muse-code), then run `muse login`.                                                                                       |
| Pi             | Install [Pi](https://pi.dev) (`npm i -g @earendil-works/pi-coding-agent`), then run `pi` and use `/login`.                                                            |

Provider CLIs must be on the server's `PATH`. If ViewCode cannot find one, set its
**Command** in provider settings, especially when using a version manager.
The Grok Build (Cursor) CLI runtime's executable is `cursor-agent`, although its login command
is `agent login`. Codex connected through ChatGPT and Antigravity can use their
managed runtimes without a `PATH` entry.

A new install starts with every provider off. The welcome screen asks which ones
you use and shows which CLIs it found, without running any of them; nothing starts
until you turn a provider on there or in **Settings → Providers**. Existing installs
keep their saved provider choices. A [company policy](#company-policy) can block
providers whatever you or a project choose.

ViewCode warns when a provider version has known compatibility problems with your
release. Check **Settings → Providers** on that environment for the recommended
version or range. When its package manager supports installing a specific version,
you can install the recommendation there. Otherwise use the provider's installer
on the environment's machine. An unlisted version is unverified.

When a provider CLI is behind its latest release, its provider card shows the
available version. **Update now** runs the installer that owns the CLI
(Homebrew, or a global npm, pnpm, Yarn, Bun, Volta, or Vite+ install), or the
CLI's own update command when ViewCode cannot tell. Update a CLI installed with
mise through mise. Cursor and Antigravity update with ViewCode. Homebrew installs
compare against the version Homebrew offers, which can trail the npm release by
a few hours.

Add another provider instance for a separate account or configuration. Each
instance can have its own environment variables, such as API keys or a custom
base URL. Mark secret values as sensitive; after saving, ViewCode does not display
their original values.

For provider-specific setup and accounts, see [Codex](./providers-codex.md),
[Claude](./providers-claude.md), [OpenCode](./providers-opencode.md),
[Grok Build](./providers-grok.md), [Antigravity](./providers-antigravity.md),
[Kiro](./providers-kiro.md), [Muse Code](./providers-muse.md), [fx](./providers-fx.md),
[Droid](./providers-droid.md), [Devin](./providers-devin.md), [Pi](./providers-pi.md), [GitHub Copilot](./providers-copilot.md), and
[ACP providers](./providers-acp.md).

### Provider check timeouts

If a working CLI times out during ViewCode's readiness check, increase its probe deadline (in
milliseconds) in the server's environment and restart:

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 viewcode serve
```

| Provider     | Environment variable                   |
| ------------ | -------------------------------------- |
| Codex        | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Import projects and conversations

Open **Settings → Projects → Import projects and their threads** on the right environment. Choose **Review all** for Claude Code, Codex and Pi sessions active in the last 30 days. Enable Pi under **Add more agents** first. For your home, Downloads or temp directory, add the folder as a project first.

Repeat for more than 100 conversations or 4 GiB per project. Import skips duplicates and inactive sessions older than 30 days. It also skips sessions over 4 GiB, 100,000 records or 32 MiB of retained history. Imported threads keep the first prompt and recent messages (200 total), omitting attachments and tool activity. For an old database, see [Upgrading older threads](./thread-migration.md).

## Company policy

IT can block providers and Tailscale for everyone on a computer. A blocked provider
stays off whatever the user, a project or the welcome screen picks, never runs, and
shows as **Blocked by your organization**. Blocked Tailscale means ViewCode never
runs the `tailscale` command, and **Settings → Connections → Tailscale** shows it as
blocked. Deploy the policy, then restart ViewCode:

```json
{
  "providers": { "codex": { "allowed": false } },
  "tailscale": { "allowed": false }
}
```

| Platform | Where                                                                                      |
| -------- | ------------------------------------------------------------------------------------------ |
| macOS    | A device configuration profile with managed preferences for `dev.viewcode.app` (same keys) |
| Linux    | `/etc/viewcode/policy.json`                                                                |
| Windows  | `C:\ProgramData\ViewCode\policy.json`                                                      |

On macOS the profile must be installed for the device, not a single user: ViewCode
reads `/Library/Managed Preferences/dev.viewcode.app.plist`.

Provider keys are `codex`, `claudeAgent`, `cursor`, `grok`, `opencode`,
`antigravity`, `commandCode`, `droid`, `devin`, `pi`, `muse` and `githubCopilot`; `acpRegistry`
blocks every agent added from the ACP registry. Only `"allowed": false` blocks.
Users cannot lift the policy from settings or the environment. A policy file that
cannot be read is reported in the server log and blocks nothing. For the other policy keys, see
[managed policy](./managed-policy.md).

## Next steps

- [User guide index](./README.md): overview of how ViewCode works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Running in the background](./background-service.md): keep a host available.
- [Updating ViewCode](./updating.md): update the app and connected servers.
