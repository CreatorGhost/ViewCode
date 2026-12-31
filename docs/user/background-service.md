# Keeping ViewCode running

For remote access, the host must stay awake and ViewCode must remain running.
The desktop app can stay open in the background. For an npm installation, start
`viewcode serve` in a terminal and keep that session open; a terminal multiplexer
can keep it alive when you disconnect from SSH.

ViewCode does not install or update the upstream managed background service. If
you manage startup with your operating system or another supervisor, launch your
installed ViewCode executable as your normal user, keep the same `--base-dir`,
and give it the provider CLIs and environment variables it needs. Stop the old
process before restarting it after an update. See [Updating ViewCode](./updating.md).

Only one server may use a home directory at a time. The default is
`~/.viewcode`, with data under `userdata`. Use your configured location if you
previously selected a different home. Uninstalling the npm package does not
remove that data.

## Configure the service environment

ViewCode installs no service of its own, so it has no `service.env` file. Set variables such as
`T3CODE_PORT` or provider keys in whatever starts the server: your shell, the systemd unit, the
LaunchAgent or the scheduled task. Restart the server after changing them.

## Host health notices

When the host is in trouble, the sidebar (or a pill at the bottom of the thread
list on mobile) says so: **Low on memory** (this can happen before
memory runs out), **Almost out of disk space** (where ViewCode keeps its data and
worktrees), or **Machine overloaded** (work waiting for a CPU or for the disk).
A machine that is merely busy shows nothing. With several machines in trouble,
one notice covers them all. On Linux the warning names the agents using the most
memory or CPU, and you can force stop one there to free the machine for the
rest. Their threads also show a warning icon in the thread list.

You can hide the notice until the problem clears, for an hour, or until tomorrow
(on mobile, swipe the pill away to hide it until the problem clears). Hiding
lasts only on that device, and a different problem always shows. A notice hidden
until the problem clears also shows again if the problem comes back later, or if
no device was connected to that machine for a while. The thread warning icons
stay. A machine running an older server can't tell when a problem clears, so there
only the timed choices are offered and a swipe hides the pill for an hour.

## Reclaim database space

**Settings → Labs → Delete old tool calls** permanently removes older tool details and reasoning above 1 GiB, including inactive subagent output after two days and ordinary thread output after 30. Messages remain. Turn this off on each host to stop deletion.

ViewCode automatically prunes old internal history while keeping conversations. Older databases that still hold freed space show a **Reclaim** button in **Settings → Maintenance** when at least 1 GiB is reclaimable (pauses the server/agents during repair).

For a server you start yourself, stop it (and the desktop app) and run:

```sh
viewcode doctor          # Interactive repair
viewcode doctor --dry-run
viewcode doctor --fix    # Non-interactive recommended repairs
```

- Needs free disk space of ~2× active data size (in `TMPDIR`/`/var/tmp` and beside the database). Large databases can take over an hour.
- `viewcode doctor` optionally offers to remove the legacy pre-0.1.0 `state.sqlite` backup only when all active projects and threads exist in the current database (`--fix` never deletes it automatically).

## After the v2 upgrade

The old `state.sqlite` stays beside `statev2.sqlite` as a recovery copy. After
checking your important threads and making a separate backup, you can remove
that old file manually. Follow [Removing the old database](./thread-migration.md#removing-the-old-database-after-the-upgrade)
for the exact files to keep and remove.
