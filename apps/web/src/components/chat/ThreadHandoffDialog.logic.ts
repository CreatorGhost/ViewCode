import { linkBatchBlockLabel, type LinkBatchBlock } from "@t3tools/client-runtime/link-batch";
import type { LinkableMachine } from "@t3tools/client-runtime/link-request";
import type { AuthMcpClientAccess } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { ThreadHandoffOption } from "@t3tools/contracts/rpc";
import { mSource, msg, type Msg } from "gt-react";

import type { MessageResolver } from "~/i18n/messages";

/**
 * The access a link made from "Move this chat" gets: the lowest a move works over. The server
 * offers no destination over a read-only link, and nothing here ever asks for more.
 */
export const HANDOFF_LINK_ACCESS = "approval-required" satisfies AuthMcpClientAccess;

/**
 * Settings and the connect dialog show in the main window only, so a link to them from a
 * popped-out chat raises that window; otherwise the click looks dead.
 */
export function revealMainWindowFrom(
  view: unknown,
  main: { readonly desktopBridge?: { readonly revealWindow: () => unknown } | undefined },
): void {
  if (view !== main) void main.desktopBridge?.revealWindow();
}

export type HandoffTileStatus = "ready" | "offline" | "expired" | "read-only" | "blocked";

/** One computer the chat could go to: linked already (`option`) or only connected (`unlinked`). */
export interface HandoffTile {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly machine: EnvironmentMachineKind;
  readonly status: HandoffTileStatus;
  readonly option: ThreadHandoffOption | null;
  readonly unlinked: LinkableMachine | null;
}

// The server's own sentences for a link that cannot carry a move; any other reason is shown whole.
const optionStatus = (option: ThreadHandoffOption): HandoffTileStatus =>
  option.reason === null || option.projectSelectionRequired === true
    ? "ready"
    : option.reason === "The link expired."
      ? "expired"
      : option.reason === "Not answering right now."
        ? "offline"
        : option.reason.startsWith("This link is read-only")
          ? "read-only"
          : "blocked";

/**
 * Linked computers first, as the server lists them, then this app's other saved computers.
 * A computer the server listed is never offered for linking again: that would replace a link,
 * and with it the access the user picked for it.
 */
export function handoffTiles(
  options: ReadonlyArray<ThreadHandoffOption>,
  machines: ReadonlyArray<LinkableMachine>,
): ReadonlyArray<HandoffTile> {
  const byId = new Map(machines.map((machine) => [machine.environmentId, machine]));
  const listed = new Set(options.map((option) => option.environmentId));
  return [
    ...options.map((option) => ({
      environmentId: option.environmentId,
      label: option.label,
      machine: byId.get(option.environmentId)?.machine ?? "server",
      status: optionStatus(option),
      option,
      unlinked: null,
    })),
    ...machines
      .filter((machine) => machine.saved !== null && !listed.has(machine.environmentId))
      .map((machine) => ({
        environmentId: machine.environmentId,
        label: machine.label,
        machine: machine.machine,
        status: machine.connected ? ("ready" as const) : ("offline" as const),
        option: null,
        unlinked: machine,
      })),
  ];
}

const STATUS_LABELS: Record<HandoffTileStatus, string | Msg> = {
  ready: msg({ context: "computer status" })`Ready`,
  offline: msg({ context: "computer status" })`Offline`,
  expired: msg({ context: "computer status, its link ran out" })`Expired`,
  "read-only": msg({ context: "computer status, its link only reads" })`Read only`,
  blocked: msg({ context: "computer status, the chat cannot move there" })`Can't move`,
};

export const handoffTileStatusLabel = (
  status: HandoffTileStatus,
  resolve: MessageResolver = mSource,
): string => resolve(STATUS_LABELS[status]);

/** Why this app cannot make the link itself, or null when one confirmation is all it takes. */
export function handoffLinkBlock(input: {
  /** The session on the chat's computer may create links. */
  readonly canLink: boolean;
  /** The session on the other computer may create pairing codes. */
  readonly canMint: boolean;
  readonly machine: Pick<LinkableMachine, "connected" | "urls">;
}): "source_no_access" | Exclude<LinkBatchBlock, "links_unknown" | "linked"> | null {
  if (!input.canLink) return "source_no_access";
  if (!input.machine.connected) return "not_connected";
  if (!input.canMint) return "no_access";
  return input.machine.urls.length === 0 ? "no_address" : null;
}

export const handoffLinkBlockLabel = (
  block: NonNullable<ReturnType<typeof handoffLinkBlock>>,
  resolve: MessageResolver = mSource,
): string =>
  block === "source_no_access"
    ? resolve(msg("Your session here cannot create links"))
    : linkBatchBlockLabel(block, resolve);

/**
 * Whether the chat holds images or files. A move carries text only, so the dialog says they
 * stay behind; only the loaded messages are looked at.
 */
export function chatHasAttachments(
  messages: ReadonlyArray<{ readonly attachments?: ReadonlyArray<unknown> | undefined }>,
): boolean {
  return messages.some((message) => (message.attachments?.length ?? 0) > 0);
}
