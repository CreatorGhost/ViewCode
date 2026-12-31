# Remote environments

Verify environment identity before sending credentials. Routes and repository matches are hints.
Never downgrade HTTPS or fall back to loopback. Changing the route set revokes PR routing trust.
Reordering preserves it. Keep [identity repair state](../../apps/server/src/environment/ServerEnvironment.ts)
across competing initializers.

## Peer links

- [Peer calls](../../apps/server/src/peer/PeerLinks.ts) intersect `T3-Mode-Limit` with the target's grant.
  Namespace retry keys by caller because callers share one target session.
- Below Full access, preserve [linkOrigin](../../apps/server/src/mcp/linkOrigin.ts) through forks,
  children and spawns. Only same-origin threads may be changed. No project, settings, schedule
  or link changes. Skip setup and layout commands. Refuse launches requiring a layout.
  Even Full access needs [layout approval](04_environment-auth.md#non-standard-principals).
- Keep thread relay read-only. Only Full access can mint client pairing on the target.
  Enforce it there. Keep pairing human-triggered and check every delegated scope for new links.

## Route traps

- Hosted pairing keeps the secret in the fragment and strips it from history.
- Chromium ignores PAC for loopback. Remote previews need fixed SOCKS5, renderer-issued media
  tickets per connection and no direct fallback. Tunnel loopback only, never link-local.
  Both listeners must verify the local OS user on Linux and macOS. Windows lacks that check.
- [SSH cleanup](../../packages/ssh/src/tunnel.ts) stops only servers it launched.
  Negotiate capabilities across versions. See [updates](07_server-updates.md).

## The desktop's local backend has no port

A local-only desktop backend listens on a Unix socket (Windows: a per-launch named pipe) instead of
loopback TCP, because some managed machines refuse or flag any listening port. Network access,
Tailscale Serve, and `T3CODE_DESKTOP_BACKEND_TCP=1` keep it on TCP. The renderer reaches the socket
as `t3code-backend://primary/`: main serves that scheme with `protocol.handle` and forwards each
request, and a preload WebSocket shim tunnels sockets over a `MessagePort` because Chromium cannot
upgrade a custom-scheme request ([transport](../../apps/desktop/src/backend/DesktopLocalBackendSocket.ts),
[shim](../../apps/web/src/lib/desktopBackendWebSocket.ts)). The scheme must stay in the single
privileged-scheme registration; any later `registerSchemesAsPrivileged` call, such as Clerk's,
replaces the list. Providers cannot dial a socket URL, so `/mcp` is reached through a stdio bridge
the server launches with its own runtime ([bridge](../../apps/server/src/mcp/McpStdioBridge.ts)).
Features that hand a loopback URL to another program (T3 Connect tunnels, Tailscale Serve, the
device hub, OpenCode's own server) still need TCP.
