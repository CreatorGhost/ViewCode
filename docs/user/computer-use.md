# Computer use (beta)

Computer use lets an agent see the apps open on the machine that runs the environment server and,
if you allow it, operate them: press buttons, fill in fields, type, click, drag, scroll and send
keyboard shortcuts. Agents reach it through the `viewcode-computer` command, which ViewCode puts on
their path, so it works with providers whose organization blocks MCP servers.

Agents work in two ways and pick per step. Where an app describes its controls to the system, they
act on a control by reference, which is exact and happens in the background: pressing a button,
setting a field or typing into it this way does not take your focus or bring the app to the front.
Where it does not, such as a 3D slicer's canvas, a game or a web page, they take a screenshot,
look at it and click, drag or scroll at a point in it.
Each action returns a fresh screenshot when Screen Recording allows it, so the agent sees the
result before its next step. A point from an older screenshot, or from a window that has since
moved, is refused rather than clicked.

## Turn it on

Open **Settings → Devices** and scroll to **Let the agent use this computer**. You can also open the
command palette and run **Let the agent use this computer…**, or search Settings for "computer use".
Pick a tile:

- **Off**: agents cannot see or touch your apps.
- **Can look**: agents can list windows, read a window's controls and take screenshots.
- **Can look and click**: agents can also act on what they see.

The setting belongs to the environment, so it applies to the machine that runs that server, even
when you are connected from another device. Turning it off stops computer actions at once. Any
change reaches a thread at its next message: ViewCode restarts that thread's agent session first,
keeping the conversation, and notes the restart in the thread.

On macOS, ViewCode needs **Accessibility** for reading and controlling windows, and **Screen
Recording** for screenshots. Each one shows as a row under the tiles: press **Allow in System
Settings**, turn ViewCode on there, and the row gets a tick when you come back. Use **Check again**
if it does not. On a remote machine, grant both in **System Settings → Privacy & Security** on that
machine. Development builds are ad-hoc signed, so macOS can forget the grant after every rebuild
even though the switch in System Settings still looks on. Remove ViewCode from the list and add it
again.

Everything else is under **More** below the tiles. **Recent actions** lists the last 100 computer
actions on that machine, newest first, with the command, how it ended and whether it took your
focus. It never includes typed text, labels or window contents, and a server restart clears it.
**Getting started** repeats these steps.

## Approvals

Looking never asks. With **Can look and click**, **Ask before computer input** under **More**
decides when an input action asks for your approval in the conversation. The
prompt shows the app, the window and the control it will act on. Text the agent wants to type is
counted, not shown.

- **Follow thread permissions** (default): in **Never ask** threads, routine actions run without
  asking; in every other mode, each input action asks. **Allow for the rest of this turn** covers
  routine actions until the current turn ends.
- **Only for risky actions**: only input that looks destructive asks, in any permission mode. That
  means controls labeled delete, send, submit, purchase or sign out, and shortcuts that quit or
  close windows. The check reads the control's label, so treat it as a safety net rather than a
  guarantee.
- **Never**: agents act without asking. Use it only when you trust what the agent is doing.

Whichever you choose, the safety floor stays. Password managers such as 1Password, NordPass and
Bitwarden, Keychain Access, System Settings, ViewCode itself and the app or terminal that started
ViewCode can never be read or controlled by an agent. Screenshots are refused while a password
manager or System Settings window overlaps the window being captured. While any approval in the
environment is waiting for you, agents cannot send input at all, so an agent can never answer an
approval for itself, whether in ViewCode, in a browser tab showing ViewCode or on a mirrored
screen.

**Show on screen** under **More** decides whether agents may bring windows to the front.
With **Whenever needed** (default) they do so for clicks, keyboard shortcuts and typing. With **Ask
once per task**, the first such action in a response asks whether to show the task on screen or
keep it in the background; in the background the agent can only act on controls by reference and
take screenshots until the response ends.

When an action needs the window in front, such as a click, a keyboard shortcut or typing into
whatever has focus, it waits while you are using the mouse or keyboard. The agent tries again a
moment later, so it does not fight you for the screen. Actions by reference in the background
go ahead.

When computer use is on, a provider's own prompt to run a plain `viewcode-computer` command, such as
listing windows or taking a screenshot, is approved for you, so it does not stack a second prompt
on top of the ones above. Agents are told to run it by the full path ViewCode installed it at, and
only that path is approved this way, so a same-named program in your project cannot borrow the
approval. Other commands still ask as usual.

These rules apply to `viewcode-computer`. macOS grants Accessibility and Screen Recording to
ViewCode as a whole, and programs an agent starts from its shell run as part of ViewCode, so an
agent with **Never ask** to the shell could reach those permissions another way. Turn the
permissions off in System Settings when you are not using computer use.

## Limits

- Clicking at a point, keyboard shortcuts, typing into whatever has focus and scrolling bring that
  window to the front, because the system delivers that input to whatever is on top. So does an
  action by reference on a control that cannot be pressed or typed into directly, or on a field
  that ignores the change, as some web page fields do.
- Screenshot-based actions need Screen Recording; without it agents can only act on controls by
  reference.
- In a sandboxed permission mode, Codex's sandbox blocks `viewcode-computer` from reaching
  ViewCode, so the agent reruns it outside the sandbox and ViewCode approves that for you. If it
  still cannot connect, use **Never ask** for that thread.
- Menu bars and open context menus are not listed as their own entries. An agent opens a menu
  and chooses from it using a screenshot.
- A window on another desktop (Space) or in full screen can be read by reference where it is,
  but an agent has to switch to it before taking a screenshot or clicking. Switching takes the
  screen like any other action in front, and asks first when your settings ask for input. Some
  apps only list windows on the current desktop; bring those onto the desktop you are using.
- Computer use runs on macOS. Linux and Windows are not supported yet.
- When ViewCode is built from source, computer use needs its helper, which is written in Rust.
  `./build.sh` builds it when Rust is installed; without it computer use shows as unavailable.
- Command Code does not support computer use.

## Beta status

Computer use is in beta. Its engine was replaced with one built on
[agent-desktop](https://github.com/vercel-labs/agent-desktop), and that engine has not yet been
confirmed on a real Mac. A reported action alone does not prove that an app accepted it; check
the returned image for the intended result.

Known gaps:

- Listing windows, reading controls, screenshots, clicking, typing and keyboard shortcuts with the
  new engine: all unconfirmed on a real Mac.
- Switching to a window on another desktop or in full screen: unconfirmed.
- Scrolling direction and distance may differ between apps.
- Typing without choosing a field first only works when the app reports which field has focus.
