// @effect-diagnostics nodeBuiltinImport:off - Streaming HTTP and Unix-socket requests need node:http; Effect's client has no socketPath or upgrade-free streaming equivalent.
/**
 * ViewCode Quick connect: serves the frames the relay Worker sends against
 * this server's own HTTP and WebSocket handling. The server is reached where
 * it listens: a TCP port, or the Unix socket of the desktop's no-port mode.
 * No route is added and no auth is bypassed; a forwarded request is an
 * ordinary request that arrives by another road, and ViewCode's pairing and
 * session checks decide what it may do.
 *
 * Plain callbacks rather than Effect: this is a byte pump between two
 * streaming APIs, and the connector wraps it.
 */
import * as NodeHttp from "node:http";

import { Undici } from "./undici.ts";
import { ORCHESTRATION_V2_WS_METHODS, WS_METHODS } from "@t3tools/contracts";
import {
  chunkBody,
  CreditGate,
  decodeCredit,
  decodeFrame,
  decodeWsMessage,
  encodeCredit,
  encodeWsMessage,
  forwardableHeaders,
  FrameType,
  makeFrame,
  makeJsonFrame,
  openPayload,
  parseRequestHead,
  parseWsClose,
  parseWsOpen,
  type HeaderPairs,
} from "@t3tools/shared/viewcodeRelayProtocol";

import type { LocalTarget } from "./viewCodeRelayHealth.ts";

/** What a Durable Object socket carried per message until Cloudflare raised it; frames add a header. */
export const LEGACY_MAX_WS_MESSAGE_BYTES = 1024 * 1024 - 64;
/**
 * Cloudflare now lets a Durable Object receive 32 MiB per WebSocket message.
 * Half of that leaves room for the frame and for a phone to parse the result.
 */
export const MAX_WS_MESSAGE_BYTES = 16 * 1024 * 1024;

/**
 * Whether this relay takes messages over the old 1 MiB. A relay that does not
 * closes the host's connection on the first one, which drops every client, so
 * a drop while a large message is unconfirmed falls back to the old limit for
 * the rest of this run. A pong after the message confirms it went through.
 */
export interface LargeMessageSupport {
  readonly maxMessageBytes: () => number;
  readonly noteSent: () => void;
  readonly noteAlive: () => void;
  /** True when this drop is what turned large messages off. */
  readonly noteDropped: () => boolean;
}

export const makeLargeMessageSupport = (): LargeMessageSupport => {
  let refused = false;
  let unconfirmed = false;
  return {
    maxMessageBytes: () => (refused ? LEGACY_MAX_WS_MESSAGE_BYTES : MAX_WS_MESSAGE_BYTES),
    noteSent: () => {
      unconfirmed = true;
    },
    noteAlive: () => {
      unconfirmed = false;
    },
    noteDropped: () => {
      const turnedOff = unconfirmed && !refused;
      if (unconfirmed) refused = true;
      unconfirmed = false;
      return turnedOff;
    },
  };
};
/** Client messages that arrive before the local WebSocket opens wait here. */
const MAX_PENDING_WS_BYTES = 4 * 1024 * 1024;
const KNOWN_RPC_TAGS = new Set<string>([
  ...Object.values(WS_METHODS),
  ...Object.values(ORCHESTRATION_V2_WS_METHODS),
]);

export interface OversizedRelayMessage {
  readonly byteLength: number;
  readonly streamId: number;
  readonly messagePrefix: string;
}

/** RPC requests a stream has seen, by id, so an oversized reply can name its method. */
const MAX_REMEMBERED_REQUESTS = 256;

const knownTag = (start: string): string | undefined => {
  const tag = /"tag"\s*:\s*"([a-zA-Z0-9._-]{1,70})"/.exec(start)?.[1];
  return tag && KNOWN_RPC_TAGS.has(tag) ? tag : undefined;
};

/** Only the RPC tag: raw payload prefixes can contain user text or tokens. */
function messageTag(
  data: Uint8Array,
  requestTags: ReadonlyMap<string, string>,
): string | undefined {
  // Replies carry the request id, not the tag, so look the request up.
  const start = new TextDecoder().decode(data.subarray(0, 256));
  const requestId = /"requestId"\s*:\s*"?(\d{1,20})/.exec(start)?.[1];
  return (requestId === undefined ? undefined : requestTags.get(requestId)) ?? knownTag(start);
}

/**
 * An oversized `Exit` is the last message of its request, so that one request
 * can be failed in its place and the socket kept. Closing the socket for it
 * dropped every other request the phone or browser had open. Anything else
 * that is too big (a stream's chunk) still closes, because the server would go
 * on sending into a request the client no longer has.
 */
export function oversizedReplyFailure(data: Uint8Array, tag: string | undefined): string | null {
  const start = new TextDecoder().decode(data.subarray(0, 256));
  if (!start.startsWith("{") || !/"_tag"\s*:\s*"Exit"/.test(start)) return null;
  const requestId = /"requestId"\s*:\s*("?)(\d{1,20})\1[,}]/.exec(start);
  if (requestId === null) return null;
  return JSON.stringify({
    _tag: "Exit",
    requestId: requestId[1] === "" ? Number(requestId[2]) : requestId[2],
    exit: {
      _tag: "Failure",
      cause: [
        {
          _tag: "Die",
          defect: {
            name: "Error",
            message: `The reply${tag ? ` to ${tag}` : ""} is too large for Quick connect. Use the same Wi-Fi or Tailscale for this, or do it on the computer.`,
          },
        },
      ],
    },
  });
}

function rememberRequest(requestTags: Map<string, string>, data: Uint8Array): void {
  const start = new TextDecoder().decode(data.subarray(0, 256));
  if (!/"_tag"\s*:\s*"Request"/.test(start)) return;
  const id = /"id"\s*:\s*"?(\d{1,20})/.exec(start)?.[1];
  const tag = knownTag(start);
  if (id === undefined || tag === undefined) return;
  requestTags.set(id, tag);
  const oldest = requestTags.keys().next();
  if (requestTags.size > MAX_REMEMBERED_REQUESTS && !oldest.done) requestTags.delete(oldest.value);
}

export interface RelayForwarder {
  /** One binary message from the relay. */
  readonly receive: (data: Uint8Array) => void;
  /** The relay connection is gone: end every stream. */
  readonly closeAll: () => void;
}

interface HttpStream {
  readonly kind: "http";
  readonly request: NodeHttp.ClientRequest;
  /** Response bytes in flight to the relay. */
  readonly window: CreditGate;
}
interface WsStream {
  readonly kind: "ws";
  readonly socket: InstanceType<typeof Undici.WebSocket>;
  readonly pending: Array<string | Uint8Array>;
  readonly requestTags: Map<string, string>;
  pendingBytes: number;
  open: boolean;
}

function toNodeHeaders(pairs: HeaderPairs): NodeHttp.OutgoingHttpHeaders {
  const headers: Record<string, string | string[]> = {};
  for (const [name, value] of pairs) {
    const existing = headers[name];
    if (existing === undefined) headers[name] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else headers[name] = [existing, value];
  }
  return headers;
}

function pairsFromRaw(rawHeaders: ReadonlyArray<string>): HeaderPairs {
  const pairs: Array<readonly [string, string]> = [];
  for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
    pairs.push([rawHeaders[index]!, rawHeaders[index + 1]!]);
  }
  return forwardableHeaders(pairs);
}

/** `Host` as the client addressed the relay, so origin-derived logic sees the public name. */
function hostHeaderFor(pairs: HeaderPairs): string {
  return pairs.find(([name]) => name === "x-forwarded-host")?.[1] ?? "localhost";
}

const validCloseCode = (code: number): boolean => code === 1000 || (code >= 3000 && code <= 4999);

export function createRelayForwarder(options: {
  readonly target: LocalTarget;
  /** Sends one binary message to the relay. */
  readonly send: (message: Uint8Array) => void;
  readonly onOversizedMessage: (details: OversizedRelayMessage) => void;
  /** Absent keeps the old 1 MiB limit. */
  readonly largeMessages?: LargeMessageSupport;
}): RelayForwarder {
  const { target, send } = options;
  const streams = new Map<number, HttpStream | WsStream>();
  const socketAgent =
    target.kind === "socket"
      ? new Undici.Agent({ connect: { socketPath: target.path } })
      : undefined;

  const abort = (streamId: number, reason: string) => {
    send(makeJsonFrame(FrameType.Abort, streamId, { reason }));
    endStream(streamId);
  };

  const endStream = (streamId: number) => {
    const stream = streams.get(streamId);
    if (!stream) return;
    streams.delete(streamId);
    if (stream.kind === "http") {
      stream.window.close(new Error("ended"));
      stream.request.destroy();
    } else {
      try {
        stream.socket.close();
      } catch {
        // Already closed.
      }
    }
  };

  const startHttp = (streamId: number, payload: Uint8Array) => {
    const head = parseRequestHead(payload);
    if (!head) return abort(streamId, "Malformed request head.");
    const window = new CreditGate();
    let request: NodeHttp.ClientRequest;
    try {
      request = NodeHttp.request({
        ...(target.kind === "socket"
          ? { socketPath: target.path }
          : { host: target.host, port: target.port }),
        method: head.method,
        path: head.path,
        // The relay requests identity from the local server; compression is
        // owned by the edge. The Cloudflare edge in front of the Worker
        // re-negotiates `content-encoding` to the phone's Accept-Encoding
        // without transcoding the body, so a compressed origin body would end
        // up mislabelled (declared gzip/br/zstd, actually the origin's brotli).
        // Forcing identity here makes the origin send uncompressed bytes with
        // no `content-encoding`, and exactly one layer (the edge) compresses,
        // so what the phone receives is always decodable.
        headers: {
          ...toNodeHeaders(head.headers),
          host: hostHeaderFor(head.headers),
          "accept-encoding": "identity",
        },
        agent: false,
      });
    } catch {
      return abort(streamId, "Invalid request.");
    }
    streams.set(streamId, { kind: "http", request, window });
    request.on("error", () => {
      if (streams.has(streamId)) abort(streamId, "The local server did not answer.");
    });
    request.on("response", (response) => {
      if (!streams.has(streamId)) {
        response.destroy();
        return;
      }
      send(
        makeJsonFrame(FrameType.ResponseHead, streamId, {
          status: response.statusCode ?? 502,
          headers: pairsFromRaw(response.rawHeaders),
        }),
      );
      void (async () => {
        try {
          for await (const chunk of response) {
            for (const part of chunkBody(chunk as Uint8Array)) {
              await window.acquire(part.byteLength);
              if (!streams.has(streamId)) return;
              send(makeFrame(FrameType.ResponseBody, streamId, part));
            }
          }
          if (!streams.has(streamId)) return;
          send(makeFrame(FrameType.ResponseEnd, streamId));
          streams.delete(streamId);
        } catch {
          if (streams.has(streamId)) abort(streamId, "The response was cut off.");
        }
      })();
    });
    if (!head.hasBody) request.end();
  };

  const startWebSocket = (streamId: number, payload: Uint8Array) => {
    const open = parseWsOpen(payload);
    if (!open) return abort(streamId, "Malformed WebSocket open.");
    const url =
      target.kind === "socket"
        ? `ws://localhost${open.path}`
        : `ws://${target.host.includes(":") ? `[${target.host}]` : target.host}:${target.port}${open.path}`;
    let socket: InstanceType<typeof Undici.WebSocket>;
    try {
      socket = new Undici.WebSocket(url, {
        protocols: [...open.protocols],
        headers: Object.fromEntries(open.headers),
        ...(socketAgent ? { dispatcher: socketAgent } : {}),
      });
    } catch {
      return abort(streamId, "Invalid WebSocket request.");
    }
    socket.binaryType = "arraybuffer";
    const stream: WsStream = {
      kind: "ws",
      socket,
      pending: [],
      requestTags: new Map(),
      pendingBytes: 0,
      open: false,
    };
    streams.set(streamId, stream);
    socket.addEventListener("open", () => {
      stream.open = true;
      send(
        makeJsonFrame(
          FrameType.WsAccept,
          streamId,
          socket.protocol ? { protocol: socket.protocol } : {},
        ),
      );
      for (const message of stream.pending.splice(0)) socket.send(message);
      stream.pendingBytes = 0;
    });
    socket.addEventListener("message", (event) => {
      if (!streams.has(streamId)) return;
      const data =
        typeof event.data === "string"
          ? new TextEncoder().encode(event.data)
          : new Uint8Array(event.data as ArrayBuffer);
      const maxMessageBytes =
        options.largeMessages?.maxMessageBytes() ?? LEGACY_MAX_WS_MESSAGE_BYTES;
      if (data.byteLength > maxMessageBytes) {
        const tag = messageTag(data, stream.requestTags);
        options.onOversizedMessage({
          byteLength: data.byteLength,
          streamId,
          messagePrefix: tag ? `{"tag":"${tag}"}` : "<RPC tag unavailable>",
        });
        const failure = oversizedReplyFailure(data, tag);
        if (failure !== null) {
          send(
            makeFrame(
              FrameType.WsMessage,
              streamId,
              encodeWsMessage("text", new TextEncoder().encode(failure)),
            ),
          );
          return;
        }
        // Clients read the tag to hold back only the subscription that was too big.
        send(
          makeJsonFrame(FrameType.WsClose, streamId, {
            code: 1009,
            reason: tag ? `Message too big: ${tag}` : "Message too big",
          }),
        );
        endStream(streamId);
        return;
      }
      if (data.byteLength > LEGACY_MAX_WS_MESSAGE_BYTES) options.largeMessages?.noteSent();
      send(
        makeFrame(
          FrameType.WsMessage,
          streamId,
          encodeWsMessage(typeof event.data === "string" ? "text" : "binary", data),
        ),
      );
    });
    socket.addEventListener("close", (event) => {
      if (!streams.delete(streamId)) return;
      send(makeJsonFrame(FrameType.WsClose, streamId, { code: event.code, reason: event.reason }));
    });
    socket.addEventListener("error", () => {
      if (streams.has(streamId)) abort(streamId, "The local WebSocket failed.");
    });
  };

  const receive = (data: Uint8Array) => {
    const frame = decodeFrame(data);
    if (!frame) return;
    // Sealing is reserved for a future client; a sealed frame cannot be opened here.
    const payload = openPayload(frame);
    if (payload === null) return;
    const { streamId } = frame;
    const stream = streams.get(streamId);
    switch (frame.type) {
      case FrameType.RequestHead:
        if (!streams.has(streamId)) startHttp(streamId, payload);
        return;
      case FrameType.RequestBody:
        if (stream?.kind !== "http") return;
        stream.request.write(payload, (error) => {
          if (!error && streams.has(streamId)) {
            send(makeFrame(FrameType.Credit, streamId, encodeCredit(payload.byteLength)));
          }
        });
        return;
      case FrameType.RequestEnd:
        if (stream?.kind === "http") stream.request.end();
        return;
      case FrameType.Credit: {
        const credit = decodeCredit(payload);
        if (stream?.kind === "http" && credit !== null) stream.window.release(credit);
        return;
      }
      case FrameType.Abort:
        endStream(streamId);
        return;
      case FrameType.WsOpen:
        if (!streams.has(streamId)) startWebSocket(streamId, payload);
        return;
      case FrameType.WsMessage: {
        if (stream?.kind !== "ws") return;
        const message = decodeWsMessage(payload);
        if (!message) return;
        if (message.kind === "text") rememberRequest(stream.requestTags, message.data);
        const value =
          message.kind === "text" ? new TextDecoder().decode(message.data) : message.data;
        if (stream.open) {
          stream.socket.send(value);
          return;
        }
        stream.pendingBytes += message.data.byteLength;
        if (stream.pendingBytes > MAX_PENDING_WS_BYTES) {
          abort(streamId, "Too much data before the connection opened.");
          return;
        }
        stream.pending.push(value);
        return;
      }
      case FrameType.WsClose: {
        if (stream?.kind !== "ws") return;
        const close = parseWsClose(payload);
        streams.delete(streamId);
        try {
          if (close && validCloseCode(close.code))
            stream.socket.close(close.code, close.reason.slice(0, 120));
          else stream.socket.close();
        } catch {
          // Already closed.
        }
        return;
      }
      default:
        return;
    }
  };

  return {
    receive,
    closeAll: () => {
      // Ending a stream removes it from the map; deleting during iteration is safe.
      for (const streamId of streams.keys()) endStream(streamId);
      void socketAgent?.close().catch(() => undefined);
    },
  };
}
