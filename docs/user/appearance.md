# Appearance and themes

Customize ViewCode's theme, light/dark appearance, math rendering, motion, read aloud, and custom
CSS. Appearance settings are saved per device or browser.

## Switch themes and appearance

- **Web and desktop**: Open **Settings → Appearance** to choose a theme and light, dark, or system mode. Hover a theme and pick its sun (light) or moon (dark) to pair different themes with each mode.
  - Open theme picker from anywhere: `Cmd+Option+A` (macOS) or `Ctrl+Alt+A` (Windows/Linux), or **Change theme** in the command palette.
  - Cycle System / Light / Dark: `Cmd+Option+Shift+A` (macOS) or `Ctrl+Alt+Shift+A` (Windows/Linux), or **Change appearance** in the command palette.
- **Mobile**: Open **Settings → Appearance**. Mobile offers the same built-in themes as desktop, starting with ViewCode Teal, plus the standard T3 Code palette. Tap a theme to use it, or tap its sun or moon to use it for light or dark mode only; a dark-only theme applies to dark mode. Mobile keeps its own theme, text, code, and terminal preferences and does not follow environment themes or defaults.
  - On Android 12+, **Material You** pulls colors from your wallpaper (configurable separately for light and dark), and **Material You Layout** controls Material You shapes and spacing independently of the theme. Selecting another theme replaces those colors.

## Window transparency

On macOS and Windows 11, the desktop app lets your desktop show through the sidebar and the
window around the chat, tinted by your theme. Turn it off with **Window transparency** in
**Settings → Appearance**; the change applies immediately. When **Reduce transparency** is on in
your system settings, the window stays solid. The browser and other systems always use a solid
background.

## Project colour

When you pick a single project in the rail and that project has a colour, the rail, the sidebar
and the composer's glow while an agent works take on its colour, lightly enough to sit on any
theme. With **All projects**, or a project without a colour, they use the theme's accent. In
**Settings → Appearance → Project colour**, turn off **Colour the app with the active project**
to keep the theme accent everywhere, or **Composer glow** to drop the glow.

To replace the desktop interface with your own build or try live edits, see [Custom frontends on desktop](./custom-frontends.md).

## Composer context

Git-backed projects show branch and worktree controls below the composer before the first message. Turn on **Settings → Appearance → Composer context** (web and desktop) to keep those controls visible after the thread starts.

## Math

Turn on **Settings → Appearance → Render math** (per device) to render LaTeX in agent replies and Markdown previews on web, desktop, and mobile.

- Supports `$…$`, `$$…$$`, `\(…\)`, `\[…\]`, and fenced `math` blocks outside of code.
- Currency like `$5 and $10` stays plain text; use `\$` to escape other literal dollar signs.
- Copying a formula or exporting a table preserves the raw TeX. The composer and sent prompts do not typeset math.

## Motion

The main sidebar, right panel, and terminal drawer slide open and closed in 300 ms by default. Use the
**Panel animations** slider to change the speed, up to 400 ms, or set it to 0 ms to open and close them
immediately. Motion is off when reduced motion is enabled in your operating system. Moving between
threads always snaps to the selected thread's panel state without replaying its transitions.

## Read aloud

On web and desktop, select the speaker button under a finished reply to hear it; select it again to
stop. Only the reply's prose is read: tool calls, progress updates, code blocks, and diagrams are
skipped, and links are read as their text. Use **Read latest reply aloud** and **Stop reading** in
the command palette, or assign `readAloud.latest` and `readAloud.stop` in **Settings →
Keybindings**. Reading stops when you switch threads.

Replies are read in a natural voice. It needs a one-time download of about 95 MB from ViewCode's
GitHub release, kept on the computer running ViewCode, and works offline afterwards. The first time
you select the speaker button the download starts and your system's voice reads that reply; the
progress shows beside the button. If the download is blocked, the system voice keeps reading and
**Settings → Appearance → Read aloud** shows why, with **Try again**.

Under **Read aloud** in **Settings → Appearance** you can:

- Choose the natural voice's size: small (about 95 MB), medium (about 165 MB), or large (about 330
  MB, the fullest sound), or **System voice (no download)**. Choosing a size downloads it once.
- Choose the voice and speed, and select **Preview** to hear them.
- Select **Remove downloaded voice** to delete every downloaded size and free the space.
- Set **Speak replies** to read each reply aloud when its turn finishes, without pressing anything.

**Speak replies** reads only the chat you have open, and only turns that finish while it is open.
**Summary** reads a short spoken version of the reply, which the turn's provider writes with its
smaller model a moment after the turn ends; the chat still shows the full reply. **Full reply**
reads the whole reply. The setting is saved on the server, so every device connected to it does the
same. Change it from the speaker menu in the chat's top bar or with **Speak mode** in the command
palette, and stop a reading the way you stop any other.

On the phone, tap the speaker button beside Copy under a finished reply; tap it again to stop. The
phone uses its system voice.

On the phone, set **Speak replies** in **Settings → Agent behavior**. **Full reply** there skips the
reply's code, and nothing is read while the app is in the background.

Speech runs on your device; your replies are never sent anywhere. Natural voices speak English. On
macOS, download more system voices in **System Settings → Accessibility → Spoken Content → System
voice → Manage Voices**.

In the desktop app, the marks along the left edge of chat follow system audio by default. The minimap appears after your second message. It needs room beside the conversation to animate. Hover over a mark to pause the animation and preview a message. Click to jump to it.

System audio includes calls and alerts. Audio stays on your device and is never saved. Starting sync requires screen access. Video stops immediately. Turn off **Settings → Appearance → Sync minimap to system audio** to stop capture, or turn it back on to retry after granting access.

## Custom themes

On web and desktop, choose **Create theme** in **Settings → Appearance** to edit a palette, import a T3 Code or VS Code theme, or export your theme as JSON. An imported VS Code theme also colors code with its syntax colors.

### Custom CSS

Open **Custom CSS** in the theme editor for styling beyond palette colors. Custom CSS is saved with the theme and included in exports.

- Use `.dark` or `:root:not(.dark)` to target one appearance.
- Target `data-slot` and other `data-` attributes (such as `[data-chat-header]` or `[data-slot="button"]`) rather than class names, which change between releases.
- External resource loading (`@import`, `image-set()`, and non-`data:`/`#id` `url()`) is blocked for security. Use a [background image](#background-image) for full-size images.
- **Recovery**: If custom CSS hides something you need, run `viewcode theme set t3-chat` on the server or press `Cmd+Option+A` / `Ctrl+Alt+A` to switch themes.

### Ask an agent

An agent running on the same machine as the server in **Full access** mode can restyle ViewCode for you (for example, "give ViewCode a solarized theme"). It publishes an [environment theme](#environment-themes) and switches connected web and desktop clients to it. Ask the agent to switch back to a built-in theme to undo. It can also arrange thread rows in the sidebar and the mobile thread list (for example, "put the branch on the top line and hide the project name"). Each device applies the layout once; your own later edits in **Settings → Appearance** (mobile: **Settings → Thread rows**) win.

## Environment themes

Environment themes and defaults come from the server serving your web app or the desktop app's
main local environment (or the local [background service](./background-service.md) when the
built-in local environment is off). Additional connections do not use them.

Select a published theme in **Settings → Appearance** to follow its palette as the server updates
it. **Duplicate** makes an independent copy you can edit. A saved custom theme with the same ID
takes precedence. If the server stops publishing the selected theme, ViewCode falls back to its
standard theme.

Manage the server default from the CLI:

```bash
viewcode theme set nightfall   # Set default and switch connected/reconnecting clients once
viewcode theme clear           # Remove the default without changing current client themes
viewcode theme show            # List the default and all published themes
```

Each client applies the default once; choosing another theme afterward sticks until the next
`viewcode theme set`. Run the command again to reapply it, even if the name is unchanged.

### Publish a theme

Save a theme exported from ViewCode into `~/.viewcode/userdata/themes/` on the server, or the `themes`
directory under your custom state directory. An existing installation configured with a different home keeps that location. The filename supplies the theme ID: `nightfall.json`
can be selected with `viewcode theme set nightfall`. Keep the filename stable when updating its colors.
Do not use `system`, `light`, `dark`, or a built-in theme's ID.

You can also use a minimal palette format—ViewCode generates the remaining tokens:

```json
{
  "name": "Nightfall",
  "appearance": "dark",
  "canvas": "#1a1b26",
  "accent": "#7aa2f7",
  "colors": {
    "terminalSelection": "#292e42",
    "error": "#f7768e"
  }
}
```

Set `appearance` to `light` or `dark` and supply hex colors for `canvas` and `accent`. ViewCode
generates the rest. The optional `colors` overrides use the names in the theme editor's advanced
view. Include an optional `css` string for [custom CSS](#custom-css). Write updates atomically
(temp file + rename) so clients never read a partial file.

### Background image

Place a JPEG, PNG, or WebP file (up to 16 MB) next to a published theme file with the same base name (e.g. `nightfall.jpg` beside `nightfall.json`), or ask an agent to set one. Reference it in the theme's CSS:

```css
[data-workspace-area="conversation"] {
  background: var(--theme-background-image) center / cover no-repeat;
}
```

Delete the image file to remove it.
