import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { T, useGT, useMessages } from "gt-react";
import type { ReactNode, SVGProps } from "react";

import { cn } from "~/lib/utils";
import { JoinComputerArt } from "../connectPhone/ConnectDeviceArt";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import {
  type HandoffTile,
  type HandoffTileStatus,
  handoffTileStatusLabel,
} from "./ThreadHandoffDialog.logic";

// Same frame as the Connect device pictures, so the tiles read as one family.
function Art(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 74 56"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    />
  );
}

function ServerArt(props: SVGProps<SVGSVGElement>) {
  return (
    <Art {...props}>
      <rect x="15" y="7" width="44" height="12" rx="3" />
      <rect x="15" y="23" width="44" height="12" rx="3" />
      <rect x="15" y="39" width="44" height="12" rx="3" />
      <path d="M22 13h.01M22 29h.01M22 45h.01" strokeWidth={3} />
    </Art>
  );
}

function AddComputerArt(props: SVGProps<SVGSVGElement>) {
  return (
    <Art {...props}>
      <rect x="14" y="6" width="46" height="30" rx="3.5" strokeDasharray="4 4" />
      <path d="M6 42h62l-4 6H10z" fill="currentColor" stroke="none" opacity={0.5} />
      <path d="M37 14v14M30 21h14" strokeWidth={2.2} />
    </Art>
  );
}

const LAPTOPS: ReadonlySet<EnvironmentMachineKind> = new Set(["laptop", "desktop"]);

const TILE =
  "group flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 text-start outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset sm:flex-col sm:gap-0 sm:px-2.5 sm:pt-4 sm:pb-3.5 sm:text-center";
const TILE_ART =
  "h-12 w-16 shrink-0 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary group-aria-pressed:text-primary sm:mb-2.5 sm:h-14 sm:w-[4.625rem]";

const STATUS_DOT: Record<HandoffTileStatus, string> = {
  ready: "bg-success",
  offline: "bg-muted-foreground/40",
  expired: "bg-warning",
  "read-only": "bg-warning",
  blocked: "bg-warning",
};

/** What stands in the way of the link, in place of the Allow button. */
export type HandoffLinkStop =
  /** A managed policy refuses it: nothing to do here or in Settings. */
  | { readonly kind: "policy"; readonly message: string }
  /** This app cannot make the link alone: Linked environments can, with a pasted code. */
  | { readonly kind: "manual"; readonly message: string; readonly settings: ReactNode };

export interface HandoffLinkConfirm {
  readonly target: string;
  readonly stop: HandoffLinkStop | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onAllow: () => void;
  readonly onBack: () => void;
}

/**
 * "Move this chat": picture tiles for where it can go, and one confirmation before a link is
 * made. Holds no state and reads no environment, so every screen of it can be drawn from props.
 */
export function ThreadHandoffDialogView(props: {
  readonly source: string;
  readonly loading: boolean;
  readonly error: string | null;
  readonly tiles: ReadonlyArray<HandoffTile>;
  readonly selected: EnvironmentId | null;
  readonly onSelect: (tile: HandoffTile) => void;
  readonly onAdd: () => void;
  /** Under the tiles, for the selected one: why it cannot move, or which project it lands in. */
  readonly detail: ReactNode;
  readonly primaryLabel: string;
  readonly primaryDisabled: boolean;
  readonly onPrimary: () => void;
  readonly confirm: HandoffLinkConfirm | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { confirm } = props;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && confirm?.busy !== true) props.onClose();
      }}
    >
      <DialogPopup className="max-w-lg">
        {confirm !== null ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {gt`Let chats move from ${{ source: props.source }} to ${{ target: confirm.target }}?`}
              </DialogTitle>
              <DialogDescription>
                {gt`Agents on ${{ source: props.source }} can then read chats on ${{ target: confirm.target }}, and start and message their own there, asking before every edit and command. They cannot change its other chats, projects or settings. This stays until you remove the link in Settings.`}
              </DialogDescription>
            </DialogHeader>
            {confirm.stop === null ? (
              <DialogPanel>
                <p className="text-muted-foreground text-xs">
                  <T>
                    The chat then moves with its code: unpushed commits and uncommitted changes
                    included. This copy becomes read-only.
                  </T>
                </p>
              </DialogPanel>
            ) : null}
            {confirm.stop !== null || confirm.error !== null ? (
              <DialogPanel>
                <p role="alert" className="text-sm">
                  {confirm.stop?.message ?? confirm.error}{" "}
                  {confirm.stop?.kind === "manual" ? confirm.stop.settings : null}
                </p>
              </DialogPanel>
            ) : null}
            <DialogFooter>
              <Button variant="outline" size="sm" disabled={confirm.busy} onClick={confirm.onBack}>
                <T>Cancel</T>
              </Button>
              {confirm.stop === null ? (
                <Button size="sm" disabled={confirm.busy} onClick={confirm.onAllow}>
                  {confirm.busy ? <Spinner size="sm" /> : null}
                  <T>Allow and move</T>
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                <T>Move this chat</T>
              </DialogTitle>
              <DialogDescription>
                <T>Pick where to continue.</T>
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <div className="space-y-3">
                {props.loading ? (
                  <p className="flex items-center gap-2 text-muted-foreground text-sm">
                    <Spinner size="sm" />
                    <T>Looking for your computers…</T>
                  </p>
                ) : props.error !== null ? (
                  <p role="alert" className="text-destructive text-sm">
                    {props.error}
                  </p>
                ) : (
                  <>
                    {props.tiles.length === 0 ? (
                      <p className="text-muted-foreground text-sm">
                        <T>No other computer yet.</T>
                      </p>
                    ) : null}
                    <div
                      role="group"
                      aria-label={gt`Computer to continue on`}
                      className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                    >
                      {props.tiles.map((tile) => {
                        const Picture = LAPTOPS.has(tile.machine) ? JoinComputerArt : ServerArt;
                        const pressed = tile.environmentId === props.selected;
                        return (
                          <button
                            key={tile.environmentId}
                            type="button"
                            aria-pressed={pressed}
                            className={cn(TILE, pressed && "border-primary bg-primary/8")}
                            onClick={() => props.onSelect(tile)}
                          >
                            <Picture className={TILE_ART} />
                            <span className="flex min-w-0 max-w-full flex-col gap-0.5">
                              <span className="line-clamp-2 text-sm font-semibold break-words">
                                {tile.label}
                              </span>
                              <span className="flex items-center gap-1.5 text-xs text-muted-foreground sm:justify-center">
                                <span
                                  aria-hidden
                                  className={cn(
                                    "size-1.5 shrink-0 rounded-full",
                                    STATUS_DOT[tile.status],
                                  )}
                                />
                                {handoffTileStatusLabel(tile.status, m)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className={cn(TILE, "border-dashed")}
                        onClick={props.onAdd}
                      >
                        <AddComputerArt className={TILE_ART} />
                        <span className="text-sm font-semibold">
                          <T>Add a computer</T>
                        </span>
                      </button>
                    </div>
                    {props.detail}
                  </>
                )}
              </div>
            </DialogPanel>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={props.onClose}>
                <T>Cancel</T>
              </Button>
              <Button size="sm" onClick={props.onPrimary} disabled={props.primaryDisabled}>
                {props.primaryLabel}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
}
