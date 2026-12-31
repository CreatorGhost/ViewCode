# Visual replies and MCP apps

Agents can answer with a page instead of only text: a chart, table, image collage, or mockup. Interactive MCP Apps also render inline. Both work on web, desktop, and mobile, including from a phone or a remote browser.

## Visual replies (HTML renders)

Ask an agent for a visual (e.g. "show this as a chart" or "make a collage of these screenshots"). The agent builds a self-contained HTML page, which appears in the thread above its written reply. It works with every provider that has ViewCode's tools.

Pages use your current theme and follow light and dark mode as you switch. Scripts run inside the page, but it is sandboxed away from ViewCode and your session. Links you click in a page open in your browser. Use the expand button to open a page full size; from there you can save it.

- **Find in thread** searches the text saved when a visual is published. It jumps to the matching visual and outlines it. You cannot search visuals published before this version or on a server without the headless browser.
- **Local images**: ViewCode embeds them when the page is published (up to 10 MB per image and 25 MB per page), so the page keeps working after the original files move or are deleted. Only threads with Full access can reference a local image by path; other threads embed it as a `data:` URI.
- **Preview browser**: Before publishing, agents verify their visual with ViewCode's bundled headless Chromium (~120 MB one-time download, shared with [remote browser tabs](./remote-access.md#browser-host-setup)).
- **Network restrictions**: Previews can load public CDN assets but block private/local-network IPs. If Clash/Mihomo fake-IP DNS causes CDN loads to fail, inline the resource, add the host to `fake-ip-filter`, or switch proxy DNS to `redir-host`.

Reverting a turn removes the pages it published, and deleting the thread deletes all of them.

## Diagrams

Flowcharts, sequence, state and class diagrams, timelines and similar diagrams come as Mermaid instead, drawn right in the reply on web, desktop and the phone, with every provider and without ViewCode's tools. Diagrams follow your theme. Click one to open it full size, where you can zoom, pan, copy it as an image, or download it as PNG or SVG. On the phone, a diagram appears once its block has finished streaming; tap it to open it full screen and pinch to zoom. The phone downloads the diagram renderer the first time, so without internet it shows the diagram's code instead.

Architecture and tech-stack diagrams of real products (clouds, frameworks, databases) are drawn with the products' official logos instead: the agent builds the diagram and shows its picture in the reply, with the full page one click away. This needs Python 3 and internet access for the logos on the machine the agent runs on; without them, or when you ask for Mermaid, you get a Mermaid diagram.

## MCP apps

MCP servers supporting the [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) standard render interactive UIs directly below their tool calls (supported on Codex and Claude Code 2.1.301+ on up-to-date ViewCode servers).

- **Safety**: ViewCode asks before an MCP app runs non-read-only server tools, posts messages to the thread, opens links (mobile), or saves files. Navigating away from its own page stops the app.
- **Session requirement**: Apps remain viewable after a turn ends, but interacting with them requires the thread's agent session to be running.
- **Full screen**: Expand an app full screen and press `Esc` (or the corner button) to return to the thread.
