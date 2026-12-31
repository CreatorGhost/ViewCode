import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { causeErrorTag } from "@t3tools/shared/observability";
import * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import type * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import {
  structuralProtocolMethod,
  summarizeNativeProtocolPayload,
} from "@t3tools/provider-core/server/nativeProtocolLogging";
import type * as AcpSessionRuntime from "./AcpSessionRuntime.ts";

function summarizeMcpAttachment(method: string, payload: unknown) {
  if (method !== "session/new" && method !== "session/load" && method !== "session/resume")
    return {};
  if (payload === null || typeof payload !== "object") return {};
  try {
    const servers: unknown = Reflect.get(payload, "mcpServers");
    if (!Array.isArray(servers)) return {};
    const transports = new Set<"http" | "sse" | "stdio" | "acp" | "unknown">();
    for (const server of servers) {
      if (server === null || typeof server !== "object") {
        transports.add("unknown");
        continue;
      }
      const type: unknown = Reflect.get(server, "type");
      if (type === "http" || type === "sse" || type === "stdio" || type === "acp")
        transports.add(type);
      // ACP v1 stdio entries have no discriminator.
      else if (type === undefined && typeof Reflect.get(server, "command") === "string")
        transports.add("stdio");
      else transports.add("unknown");
    }
    return {
      mcpServerCount: servers.length,
      mcpTransports: [...transports],
      // Attachment describes the request; the agent has not confirmed tool discovery.
      toolsAvailability: "unverified",
    };
  } catch {
    return {};
  }
}

function formatRequestLogPayload(event: AcpSessionRuntime.AcpSessionRequestLogEvent) {
  return {
    method: structuralProtocolMethod(event.method),
    status: event.status,
    request: summarizeNativeProtocolPayload(event.payload),
    ...summarizeMcpAttachment(event.method, event.payload),
    ...(event.result !== undefined ? { result: summarizeNativeProtocolPayload(event.result) } : {}),
    ...(event.cause !== undefined
      ? {
          errorTag: causeErrorTag(event.cause),
          reasonCount: event.cause.reasons.length,
        }
      : {}),
  };
}

export const makeAcpNativeLoggerFactory = Effect.fn("makeAcpNativeLoggerFactory")(function* () {
  const random = yield* SecureRandom.SecureRandom;
  return (input: {
    readonly nativeEventLogger: ProviderEventLoggers.EventNdjsonLogger | undefined;
    readonly provider: ProviderDriverKind;
    readonly threadId: ThreadId;
  }): Pick<AcpSessionRuntime.AcpSessionRuntimeOptions, "requestLogger" | "protocolLogging"> => {
    const writeNativeAcpLog = Effect.fn("AcpNativeLogging.writeNativeAcpLog")(
      function* (logInput: { readonly kind: "request"; readonly payload: unknown }) {
        if (!input.nativeEventLogger) return;
        const observedAt = DateTime.formatIso(yield* DateTime.now);
        yield* input.nativeEventLogger.write(
          {
            observedAt,
            event: {
              id: yield* random.uuidV4(),
              kind: logInput.kind,
              provider: input.provider,
              createdAt: observedAt,
              threadId: input.threadId,
              payload: logInput.payload,
            },
          },
          input.threadId,
        );
      },
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.interrupt
          : Effect.logWarning("Failed to write native ACP event log.", {
              errorTag: causeErrorTag(cause),
              reasonCount: cause.reasons.length,
              provider: input.provider,
              threadId: input.threadId,
            }),
      ),
    );

    return {
      requestLogger: (event: AcpSessionRuntime.AcpSessionRequestLogEvent) =>
        writeNativeAcpLog({
          kind: "request",
          payload: formatRequestLogPayload(event),
        }),
    };
  };
});
