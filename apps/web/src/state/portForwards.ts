import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { DesktopPortForward } from "@t3tools/contracts/ipc";
import { allowsPreviewTunnel } from "@t3tools/contracts/managedPolicy";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { type M, msg } from "gt-react";

import type { ConnectionTarget } from "@t3tools/client-runtime/connection";

import { tunnelsEnvironmentLoopback } from "../browser/browserTargetResolver";
import { translatableError } from "@t3tools/client-runtime/errors";
import { ipcErrorMessage } from "../lib/ipcError";

const EMPTY_FORWARDS: ReadonlyArray<DesktopPortForward> = [];

const previewBridge = () =>
  typeof window === "undefined" ? undefined : window.desktopBridge?.preview;

/** Ports of other environments the desktop app forwards to this machine; empty elsewhere. */
const portForwardsAtom = Atom.make(
  Stream.callback<ReadonlyArray<DesktopPortForward>>((queue) =>
    Effect.gen(function* () {
      const bridge = previewBridge();
      if (!bridge) return yield* Effect.never;
      let changed = false;
      yield* Effect.acquireRelease(
        Effect.sync(() =>
          bridge.onPortForwards((forwards) => {
            changed = true;
            Queue.offerUnsafe(queue, forwards);
          }),
        ),
        (unsubscribe) => Effect.sync(unsubscribe),
      );
      const initial = yield* Effect.promise(() => bridge.listPortForwards());
      if (!changed) Queue.offerUnsafe(queue, initial);
      return yield* Effect.never;
    }),
  ),
  { initialValue: EMPTY_FORWARDS },
).pipe(Atom.keepAlive, Atom.withLabel("desktop:port-forwards"));

export function usePortForwards(): ReadonlyArray<DesktopPortForward> {
  return AsyncResult.getOrElse(useAtomValue(portForwardsAtom), () => EMPTY_FORWARDS);
}

/** Only the desktop app forwards, and only from environments whose tunnel it may use. */
export const canForwardPorts = (environment: {
  readonly entry: { readonly target: ConnectionTarget };
  readonly serverConfig: Parameters<typeof allowsPreviewTunnel>[0] | null;
}): boolean =>
  previewBridge() !== undefined &&
  tunnelsEnvironmentLoopback(environment.entry.target) &&
  environment.serverConfig !== null &&
  allowsPreviewTunnel(environment.serverConfig);

/**
 * The environment runs on this computer, so its localhost is already this one's. ViewCode: only
 * starting a forward finds this out. Nothing asks in the background: that probe ran on every
 * remote chat opened and every 30 seconds after it failed, and the Windows app closed with it.
 */
class SameMachineForwardError extends Schema.TaggedError<SameMachineForwardError>()(
  "SameMachineForwardError",
  { text: Schema.String, cause: Schema.Defect() },
) {
  override get message(): string {
    return this.text;
  }
}

const isSameMachineForwardError = Schema.is(SameMachineForwardError);
export const isSameMachineForward = (error: unknown): boolean => isSameMachineForwardError(error);

export const findPortForward = (
  forwards: ReadonlyArray<DesktopPortForward>,
  environmentId: EnvironmentId,
  remotePort: number,
) =>
  forwards.find(
    (forward) => forward.environmentId === environmentId && forward.remotePort === remotePort,
  );

export function forwardPort(environmentId: EnvironmentId, remotePort: number, m: M) {
  const bridge = previewBridge();
  if (!bridge)
    return Promise.reject(translatableError(msg("Port forwarding needs the desktop app.")));
  return bridge.forwardPort(environmentId, remotePort).catch((error: unknown) => {
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.includes("LoopbackTunnelSameMachineError")) {
      throw new SameMachineForwardError({
        text: m(
          msg`This environment runs on this computer, so localhost:${{ port: remotePort }} already reaches it.`,
        ),
        cause: error,
      });
    }
    throw new Error(
      raw.includes("LoopbackTunnelUnavailableError")
        ? m(msg("This environment can't be reached right now. Try again once it reconnects."))
        : ipcErrorMessage(error),
      { cause: error },
    );
  });
}

export function stopPortForward(environmentId: EnvironmentId, remotePort: number) {
  return previewBridge()?.stopPortForward(environmentId, remotePort) ?? Promise.resolve();
}

/** `url` with its host and port moved to the forward's end on this machine. */
export function forwardedUrl(forward: DesktopPortForward, url?: string): string {
  const local = new URL(url ?? "http://localhost/");
  local.hostname = "localhost";
  local.port = String(forward.localPort);
  return local.toString();
}
