# Messages and context

Use the composer to send prompts, attach files, reference threads or pull requests, invoke skills, and steer or queue follow-ups.

## Where the agent works

Before the first message, open **Workspace** in the strip above the composer and pick a tile:

- **In my folder**: edits your files directly.
- **In a separate copy**: works in a Git worktree, so your files stay untouched.

**More** holds the branch; it opens by itself when you are off the default branch. The branch also stays in the strip. The mobile apps still call these **Current checkout** and **New worktree**. To choose how often the agent asks you, see [permission modes](./permission-modes.md).

## Limits and large pastes

- **Message length**: Up to 120,000 characters.
- **Large pastes**: Pasting 32 KiB+ of text (or any paste that would exceed the message limit) turns it into a text-file attachment so it doesn't bloat the prompt. Use `Cmd+Shift+V` (Apple) or `Ctrl+Shift+V` (Windows/Linux) to paste inline instead.

## Formatting

The composer renders Markdown live as you type and reveals raw markers when your cursor enters styled text. The agent receives the exact Markdown you typed.

- Disable live styling, list continuation and nesting, and wrapping of selected text in **Settings → Chat → Rich text composer**.
- Standard Markdown triggers (`- `, `1. `, `- [ ] `, `> `, `# `, `---`, and ` ``` ` + Enter) create lists, quotes, headings, rules, and code blocks.
- In lists/quotes, `Shift+Enter` continues (or exits on an empty line), and `Tab` / `Shift+Tab` indents or outdents.
- In code blocks, `Enter` keeps indentation, `Tab` / `Shift+Tab` indents selected lines, and closing ` ``` ` + Enter (or two blank lines) exits the block.

## Attach files

Attach up to **100 files** per message:

- **Images**: Up to 10 MiB each, 80 MiB total per message. HEIC/HEIF photos are converted to JPEG, and oversized photos are resized automatically.
- **Other files (including videos)**: Up to 50 MiB each (subject to environment limits). On web and desktop, an environment on this computer or one you reach directly over Tailscale takes files up to 2 GiB each. Video attachments pass a file path; only [Antigravity](./providers-antigravity.md#skills-and-attachments) sends supported videos natively to Gemini models.

Files upload to the environment's machine as soon as you attach them, and all uploads must finish before sending. Provider and model limits still apply.

- **Web and desktop**: Drag, paste, or pick files. Reloading before an upload finishes requires re-attaching.
- **Mobile**: Pick files, share into ViewCode via the system share sheet, or drag images in Android split screen.

In the desktop app, when the thread's environment runs on this computer, drag a
folder onto the composer or choose **Folder…** from the attach button to add its
path. Nothing is uploaded, so there is no size limit; the agent reads the folder
in place.

In the desktop app on its own machine, files other than images aren't uploaded:
each one goes into the message as its path, so there's no size limit and the
agent reads it straight from disk. A whole movie works. Images still upload so
the model can see them (an image over 50 MiB goes in as its path instead), and
remote environments upload as described above. A file over 50 MiB is followed by
its size, such as `(7.2 GB)`, so the agent doesn't try to read it whole.

A file over the upload limit can't go to an environment on another computer, or
in from a browser tab, which never sees file paths. ViewCode says which applies:
copy the file to that computer, use a chat that runs on this one in the desktop
app, or type the file's path.

See [images and videos](#images-and-videos-in-messages) for previewing and saving media.

When answering an agent's **question**, choose **Attach files**, paste an image or tap the mobile attachment button. Only custom answers support files. The 100-file limit covers the entire set of answers. The agent gets saved paths.

## Send while the agent is working

Choose your default follow-up behavior in **Settings → Chat → Follow-up behavior** (per client):

- **Queue**: Holds the message on the server for the next turn.
- **Steer**: Injects the message into the running turn (when supported by the agent).

Shortcuts while a turn is running:

- **Opposite action**: `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) uses the non-default action. If your send shortcut already requires `Cmd/Ctrl+Enter`, add `Shift`. On mobile, long-press the send button or use `Cmd/Ctrl+Return` on a hardware keyboard.
- **Send oldest queued message now**: `Ctrl+Enter` sends the first queued message immediately outside the terminal and other text inputs (including while typing in the composer on macOS, or when the composer is empty on Windows/Linux). `Cmd+Shift+Enter` (macOS) or `Ctrl+Shift+Enter` (Windows/Linux) works from anywhere outside the terminal, including while typing in the composer. Remap `thread.steerQueuedMessage` in **Settings → Keybindings**.

- **Edit most recently queued message**: `Option+Up` (macOS) or `Alt+Up` (Windows/Linux) at the start of the composer (`thread.editQueuedMessage`).

Slash commands (such as `/compact` or `/context`) wait for the current turn to finish rather than steering into it. [Goal](#goals) commands are the exception.

## Queue messages offline on mobile

Mobile keeps local copies of draft attachments, so you can preview them and queue
messages while disconnected. Uploads resume when you reconnect. Drafts and queued
messages survive app restarts. Keep the saved environment to send them when it
reconnects.

## Custom models and defaults

- **Remembered defaults**: ViewCode remembers your last provider, model, and options for new threads. A project's configured model overrides this. Leaving reasoning level or service tier unset uses the provider's default.
- **Custom models**: Add unlisted models in **Settings → Providers → Models** (web and desktop; not supported for Antigravity, which uses its account catalog).
- **Rename a built-in model across all clients**: Add an entry in the server's `userdata/settings.json`:

```json
{
  "providerInstances": {
    "codex": {
      "driver": "codex",
      "config": { "customModels": [{ "slug": "gpt-5.5", "name": "Team GPT" }] }
    }
  }
}
```

## Quote an assistant response

- **Web and desktop**: Select text in an assistant message or an expanded proposed plan and click **Cite** in the toolbar next to the selection. Click the pencil on the chip to add or edit a comment; click the chip to jump back to the source. To ask about the selection without interrupting the thread, choose **Ask in side chat** instead.
- **Mobile**: Long-press an assistant response or proposed plan, select text, and tap **Cite**. Tap a quote chip to edit its comment, remove it, or jump to the source.

Quoted text and comments count toward the message length limit and are preserved across copy/paste and [stashed prompts](#prompt-stash).

## Find in a thread

Press `Cmd/Ctrl+F` with a thread focused, or run **Find in thread** from the command palette. Matches
are counted across the whole conversation, highlighted as you step with `Enter` and `Shift+Enter`,
and `Esc` closes the bar. The shortcut is left alone in the terminal, editors and the diff viewer.

## Fork from a message

Choose **Fork from here** on a finished user message to open a new thread in the
same project with the conversation through that message. Its assistant reply and
later messages are excluded. The fork keeps an independent copy of that prefix;
continuing it starts a fresh provider session. Working-tree files are not rewound.
See [portable handoffs](./portable-handoffs.md#fork-at-a-user-message).

## Files edited while the agent works

While a turn runs, a strip above the composer lists the files the agent has edited so far. Each opens
its diff; with many files it collapses to a count and **View changes**.

## Recall a sent prompt

On web and desktop, press `ArrowUp` in an empty composer to recall earlier prompts in the thread. Older prompts load as you reach them. Press `ArrowDown` to move forward. Recall restores prompt text along with thread and machine mentions. Editing a recalled prompt turns it into a normal draft.

## Suggested next prompt

After a turn completes, the empty composer shows a predicted next message (tab complete) for providers that support it. It is on by default. Turn it off in **Settings → Threads → Suggest next prompt** (web and desktop). Each environment keeps its own setting.

- Press `Tab` or `Right Arrow` to accept or `Escape` to dismiss. On mobile, type a space in the empty composer to accept.
- Each suggestion uses one cached request against your plan's usage. Predictions never run tools.
- Open threads may need a restart to pick up a change to the setting. Codex needs CLI version 0.165+ (update in **Settings → Providers**).

## Edit an earlier prompt

On web and desktop, select **Edit from here** under a sent message to rewind the conversation to before that message and return it to the composer:

- **Revert and keep changes**: Rewinds the conversation only.
- **Revert files too**: Restores workspace files to the checkpoint before that message (including your own edits). Only available for worktree threads when no other thread or active session shares that directory.

Rewinding removes later messages from the active thread and provider history (requires provider rewind support), but cannot undo external actions or separate provider memory.

## Switch providers

When switching providers or resuming a fork without native history, repeat essential constraints and reattach files. The new session gets selected history, prioritizing the original request and recent turns. It can retrieve older messages. Attachments and reasoning traces don't transfer. Set `T3CODE_CONTEXT_HANDOFF_TOKEN_CAP` on the server to change the initial allowance (default 16,000 tokens, range 1,024–64,000). See [Context in portable handoffs](./portable-handoffs.md).

On web and desktop, the **Context handoff** line shows how much was carried over. Click it to see what the new agent was given: the text sent (or, for older chats, the text prepared), the messages carried over and what did not fit. Click **Context compacted** to read the summary a provider kept; Codex and other providers that do not share one show only the before and after sizes. Guest links show neither. Mobile shows the lines but does not open them yet.

## Prompt stash

On web and desktop, press `Cmd+S` (macOS) or `Ctrl+S` (Windows/Linux) to stash the current draft and its attachments (wait for uploads to finish first). Press the same shortcut in an empty composer to restore the stash (or open the stash menu if you have multiple).

- Holds up to 100 prompts in browser storage; stashes are never auto-deleted.
- Stashes with uploaded files must be restored in their original environment. Uploads expire after 24 hours; use **Attach again** or remove expired files before sending.

## Dictation on web and desktop

Select the microphone in the composer, press `Cmd+Shift+Space` on macOS or
`Ctrl+Shift+Space` on Windows and Linux, or use **Dictate into the composer** in
the command palette. Words appear in grey while you speak. Select the check
mark, or press the shortcut again, to insert the text where your cursor is, then
review it before sending. Select the cross or press `Esc` to discard it.
Dictation stops after five minutes and inserts what it heard.

The first time, the speech model (about 65 MB) downloads from ViewCode's GitHub
release to the computer running ViewCode, and the composer shows its progress.
After that, dictation works offline. Speech is transcribed on the device you
dictate on, in English; your audio is never sent anywhere.

If the browser or macOS asks, allow the microphone. Once it's blocked, allow it
again in the browser's site settings or, on the desktop app, in **System
Settings → Privacy & Security → Microphone**.

This built-in dictation is the **On this computer** tile under **You talk** in
**Settings → Voice**; the tile shows the model's size and a download button until
it is ready, and **Try it** shows what it hears. Pick another tile, or turn the
card's switch off, to stop using it. Remove the downloaded model under **More**
there, or in **Settings → Appearance → Dictation**.

## Read replies aloud

In **Settings → Voice**, the **It talks** card picks where replies are read: **On this
computer** (the speaker button's natural or system voice), an **Online service**, or another
connected computer. **Try it** speaks a sample sentence; voice, speed, speak mode and the full
provider list are under **More**. Then use **Read aloud**
beside a completed assistant reply. Select it again to stop playback. Leaving the
thread stops it; on mobile, screens opened over the thread, such as a file preview, keep it
reading. Code blocks are skipped by default.

The paragraph and the word being read are highlighted, and the thread scrolls along until
you scroll away. ElevenLabs reports when each word is spoken. For Grok TTS, OpenRouter and local
models, the highlighted word is an estimate unless you download **Word timing** (about 200 MB) in
**Settings → Voice → It talks → More**. With it, your environment lines the reply's words up with the
audio, and reading picked up at a word starts right on it rather than at its sentence. Words not
written in the Latin alphabet are still estimated.

While a reply is read, a small player above the composer pauses, stops, and changes the speed,
and brings you back to the word being read after you scroll away. Click or tap any word in the
reply to continue reading from it. You can also select text in a reply and choose **Read from
here**.

System voices run on your device. Grok TTS, OpenRouter, and ElevenLabs send the reply text
through your selected environment and use API billing. They share the API keys saved for dictation. Choose a model and
voice, then use the preview to try it. For OpenRouter, you can choose **Sign in with OpenRouter**
instead of pasting a key: OpenRouter creates a key for your environment after you approve it. If
your environment isn't reachable over HTTPS or on this computer, OpenRouter shows a code to paste
back into ViewCode instead.

**Local model** reads replies on your selected environment, so the text never leaves it.
Download a model once from the same settings page, where you can search models and filter them by
language. The list starts filtered to your language, so clear the filter to see every model.
Kokoro (about 220 MB) is the default, with natural English voices plus Spanish, French, Hindi,
Italian, and Portuguese. Qwen3-TTS 1.7B (about 2.8 GB) sounds the most natural and reads numbers
and units best in ten languages, but needs a GPU and about 7 GB of memory; Qwen3-TTS 0.6B (about
2 GB) is close behind and lighter. Tiny models such as Kale TTS, Piper, Kitten TTS Mini, and
Pocket TTS stay fast without a GPU, while the largest need a GPU and several gigabytes of memory.
Models with recorded voices imitate speakers from LibriTTS-R audiobook recordings. A few models
are licensed for non-commercial use only, and their descriptions say so. Like dictation models,
they reuse a copy already in the Hugging Face cache, and on web or desktop you can paste the path
of a copy elsewhere and choose **Use existing**. Local models use the GPU through Metal on Apple silicon Macs and Vulkan on Windows
and Linux, and run on macOS, Windows, and Linux with glibc 2.28 or newer.

On mobile, **Background playback** allows speech to continue while the app is in the background.

## Voice input

Dictate into the composer with the microphone button or `mod+shift+d` (web and desktop). Audio stays on-device or goes only to the computer or online service you pick under **You talk** in **Settings → Voice**. See [Voice input](./voice-input.md) for setup, mobile dictation, and microphone priority.

## Queued messages

Queued messages appear at the end of the thread (web/desktop) or above the composer (mobile). From a queued message you can:

- **Send now**: Injects it immediately into a running turn (or moves a slash command to the front of the queue).
- **Edit**: Opens the message and its attachments in the composer without losing your existing draft.
- **Remove**: Cancels the queued message.

If you stop the agent or the server restarts, queued messages pause in order. Click **Resume** in an empty composer (or send a new message) to continue. When the provider supports native continuation, **Resume** continues without sending a new prompt.

## Commands and skills

`/fork` starts another thread through the last completed reply. Use [side chats](./thread-sidebar.md#side-chats) for a quick question.

Type `/` for commands or `$` for skills from the selected environment and provider.

The slash menu also includes skills unless you turn off **Settings → Chat →
Show skills in slash menu** (under Advanced). Only skills enabled for the provider are listed.

Type `:skill-name` to use the same skill picker as a text expander on web, desktop, or mobile. Choosing a local skill inserts its instructions into your draft, without the YAML metadata. Edit or remove the text before sending; the skill file stays available for reuse. Unreadable or truncated files leave your draft unchanged. Remote-only skills still use `$` invocation.

After you add or change skills, plugins, or MCP servers, use **Restart agent
session** in the command palette on web and desktop. The conversation continues,
and your next message starts the agent again with the new setup.

Provider commands must start the message to run. ViewCode commands such as
`/model` and `/plan`, and skill mentions, work on any line. `/goal`, `/debug` and
`/default` set the thread's goal and debug mode; see
[Goals and debug mode](./goals-and-debug-mode.md).

`/clear` starts a fresh provider session in the same thread (earlier messages and diffs stay
visible above a **New session** divider). Turn on **Settings → Appearance → Thread details →
Context window** to view reported context usage. For automatic idle compaction on Claude, see
[compact long conversations](./providers-claude.md#compact-long-conversations).

Send `/compact` in an existing conversation to reduce context usage when the
provider supports it. On web and desktop, the ring beside the send button opens a card
with the thread's context (used, free and the space reserved for compaction), the
provider's plan limits and a **Compact now** button; it reports how many tokens a
compaction freed.

## Goals

Send `/goal` followed by what "done" means to set a thread goal on any provider.
The goal stays with the thread across provider and account changes. Use `/goal`
alone to edit it, or `/goal pause`, `/goal resume` and `/goal clear` to manage it.
This is ViewCode's goal feature; it does not start autonomous turns between your
messages. See [Goals and debug mode](./goals-and-debug-mode.md).

## Context in your message

Attached context—files, terminal excerpts, diff/file review comments, preview annotations, pull requests, and threads—appears as inline chips at your cursor. Click a chip to inspect or open its source; copy/paste and [Prompt stash](#prompt-stash) preserve chips across drafts.

A pull request appears as its icon and number. Its color reflects whether it was open, draft,
merged, or closed when it was attached. Select it to inspect the captured title and branches,
then choose **Open pull request** to visit the pull request. On web and desktop, type `#` to browse the newest
pull requests in the current project's repository. Pull requests linked to the thread are included
from any repository and listed first, after any exact number match. Continue typing digits to filter the recent list
by any part of its pull request numbers. A complete number is also resolved directly, even when that
pull request is older than the recent list. Type a single word after `#` to search pull requests in
the repository by text. Choose a result to insert it as a chip.

Another thread can be context too. Type `@` followed by part of its title to pick one from
the same server, or on web and desktop drag a thread out of the sidebar and drop it on the
composer; a multi-selection drops together. The chip shows the thread's current title and
opens it when selected. Your prompt only carries a reference: the agent reads the thread's
history on demand, so attaching a long thread costs nothing until the agent looks. Attaching a
thread does not change it, and the agent cannot send messages to it unless you ask.

Dropping a thread from another environment attaches a saved transcript file. The source
environment must be connected and up to date. The transcript includes the visible history and
saved text context at the time of the drop; later messages and the contents of attached files
are not copied. The agent can read the saved transcript after the source disconnects. Normal
file attachment limits apply.

Images keep their thumbnail shelf above the text and also get a chip at your cursor, so you can
say exactly which image you mean. Deleting an image chip leaves the image on the shelf; removing
the thumbnail asks first when the image is still mentioned in your text, then removes both. Files
exist only as chips: deleting a file's last chip removes the file from the message.

Copy text that holds chips and paste it into another draft, in the same thread or another one,
and the chips come along with what they point to. Images and files are fetched again from the
environment they came from; while that happens the chip shows a dashed outline, and if it cannot
complete ViewCode tells you and leaves the chip for you to remove or replace. A chip whose
context is no longer available shows the same dashed outline; hover it for what to do.

Copying a message with the copy button, or copying text out of it, gives other apps readable
Markdown with a link in place of each chip. Older messages that were sent before chips still
show their context. Stashing a prompt keeps its chips and what they point to; restoring brings
them back.

On web and desktop, a part of a reply drafted for you to send, set apart as a quote or between
two horizontal lines, has its own copy button when you hover it. It copies just that part, with
its formatting for apps that keep it (Slack, email, Notion, Google Docs) and as clean plain text,
without Markdown symbols, everywhere else. The arrow next to it copies for Slack, for WhatsApp,
as Markdown or as plain text instead, and the button keeps your last choice on that device.
A whole reply's copy button works the same way: it copies the reply as Markdown, and the arrow
next to it copies it for Slack, for WhatsApp or as plain text.

On mobile, tap a chip to inspect its content. File references open the current file; attached
files show the copy that was attached to the message.

Type `@` and part of a project name to insert its folder path; projects on the thread's machine
appear with their full paths, even outside the current workspace. Type `@` and part of a model or
provider name (e.g. `@opus` or `@opus:opencode`) to reference a model in your prompt, such as for
delegation, without changing the thread's model. With Linked environments enabled, `@` also finds
threads on a linked machine, and a copied thread link pasted into the composer becomes a chip.

## Attached files

Select any file chip in a draft or sent message to preview it (syntax-highlighted code/JSON, rendered/raw Markdown/HTML/CSV/TSV, audio playback, and ZIP folder browsing). Select **Load anyway** when a remote attachment exceeds the preview download limit.

When a preview asks for a file password, enter it and select **Unlock**. ViewCode uses the password on your device. Web and desktop can unlock supported PDF, ZIP, Office, and OpenDocument files. The mobile app can unlock ZIP attachments, and Android can unlock PDFs. Ebooks protected by DRM need a compatible reader.

## Images and videos in messages

Select an image or video attachment or link to preview it.

- **Web and desktop**: Right-click media to save it or copy its path/URL.
- **Mobile**: Long-press a thumbnail and choose **Save or share**.

File links point to the file on the environment's machine, so moving or deleting the original breaks the preview—save a copy if you need to keep it.

## Files outside the workspace

Following an agent's file link to a file outside the workspace opens it read-only. External HTML files cannot load neighboring scripts, styles, or images.

## HTML and PDF files in the file viewer

On web and desktop, HTML and PDF files open as rendered pages. Switch an HTML
file to source view to read its markup; a link to a specific line opens source
automatically. HTML previews cannot access your ViewCode session.

The file viewer recognizes images, HTML, and PDF files by their filename extension,
including filenames or folders containing `#` or `?`.

On mobile, select a PDF attachment or link to open it. iOS uses the native viewer;
Android opens a compatible installed file viewer.
