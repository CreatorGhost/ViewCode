// ViewCode: what a handoff or a compaction carried, opened in a dialog from its timeline row.
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { T, Var, useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { Button, InlineButton } from "../ui/button";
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

type HandoffItem = Extract<OrchestrationV2TurnItem, { type: "handoff" }>;

export type ContextDetailState =
  | { readonly status: "loading" }
  | { readonly status: "unavailable" }
  | { readonly status: "error" };

export const countWords = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;

/** A handoff detail's text: what was sent when the server saved it, else what was prepared. */
export const handoffShownText = (detail: HandoffItem) => detail.sentText ?? detail.summary ?? "";

const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
const COMPACT_LINES = 12;
const isLong = (text: string) => text.split("\n").length > COMPACT_LINES || text.length > 900;

/** The text, twelve lines of it until the reader asks for everything. */
function ContextText(props: { readonly text: string }) {
  const [everything, setEverything] = useState(false);
  const long = isLong(props.text);
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <div className="w-full rounded-md border border-border/70 bg-muted/30 px-3 py-2.5">
        <pre
          tabIndex={everything ? 0 : undefined}
          className={cn(
            "font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere text-foreground select-text",
            // Twelve lines of leading-5.
            everything ? "max-h-[50vh] overflow-auto" : "max-h-60 overflow-hidden",
          )}
        >
          {props.text}
        </pre>
      </div>
      {long ? (
        <span className="text-xs">
          <InlineButton onClick={() => setEverything((current) => !current)}>
            {everything ? <T>Show less</T> : <T>Show everything</T>}
          </InlineButton>
        </span>
      ) : null}
    </div>
  );
}

function Pending({ state }: { readonly state: ContextDetailState }) {
  return (
    <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
      {state.status === "loading" ? (
        <>
          <Spinner className="size-3.5" />
          <T>Loading</T>
        </>
      ) : state.status === "unavailable" ? (
        <T>This is no longer available.</T>
      ) : (
        <T>Could not load this. Close it and open it again.</T>
      )}
    </div>
  );
}

function CopyTextButton({ text }: { readonly text: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard<void>();
  return (
    <Button type="button" variant="outline" onClick={() => copyToClipboard(text)}>
      {isCopied ? <T>Copied</T> : <T>Copy</T>}
    </Button>
  );
}

type HandoffTab = "text" | "messages" | "left-out";

export function HandoffSentDialog(props: {
  readonly open: boolean;
  readonly onClose: () => void;
  /** The agent or model the context went to, as the row names it. */
  readonly target: string;
  readonly reason: HandoffItem["reason"];
  readonly detail: HandoffItem | ContextDetailState;
}) {
  const gt = useGT();
  const [tab, setTab] = useState<HandoffTab>("text");
  const { target } = props;
  const detail = "type" in props.detail ? props.detail : null;
  const carried = detail?.carriedOver;
  const wasSent = detail?.sentText !== undefined;
  const waiting = detail?.delivered === false;
  const text = detail === null ? "" : handoffShownText(detail);
  const dropped = carried?.messages.filter((message) => message.sent === false).length ?? 0;
  const sentMessages = (carried?.messages.length ?? 0) - dropped + (carried?.moreMessages ?? 0);
  const leftOut = carried?.omittedItems === undefined ? null : carried.omittedItems + dropped;
  const total = leftOut === null ? 0 : sentMessages + leftOut;
  const title = wasSent
    ? gt`Sent to ${{ target }}`
    : waiting
      ? gt`Will be sent to ${{ target }}`
      : detail === null
        ? gt`Context for ${{ target }}`
        : gt`Prepared for ${{ target }}`;
  const tabs: ReadonlyArray<{ readonly id: HandoffTab; readonly label: string }> = [
    { id: "text", label: gt`Text` },
    ...(carried !== undefined && carried.messages.length > 0
      ? [
          {
            id: "messages" as const,
            label: gt`Messages carried over (${{ count: carried.messages.length + (carried.moreMessages ?? 0) }})`,
          },
        ]
      : []),
    ...(leftOut === null ? [] : [{ id: "left-out" as const, label: gt`Left out` }]),
  ];
  const shown = tabs.some((candidate) => candidate.id === tab) ? tab : "text";
  const why =
    props.reason === "resume_fallback"
      ? gt`Why: ${{ target }} could not reopen its earlier session, so the chat was sent again.`
      : props.reason === "fork"
        ? gt`Why: this chat was started from another chat.`
        : props.reason === "merge_back"
          ? gt`Why: a side chat was merged back into this one.`
          : props.reason === "import"
            ? gt`Why: this chat was brought in from outside the app.`
            : gt`Why: ${{ target }} had not seen this chat, so it was given the story so far.`;
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {detail === null
              ? gt`What the agent is given when the chat moves to it.`
              : wasSent
                ? detail.sentAs === "injected"
                  ? gt`Added to the history ${{ target }} starts from, before your message.`
                  : gt`Placed in front of your message to ${{ target }}.`
                : waiting
                  ? gt`Not sent yet. It goes out with your next message.`
                  : gt`This is the text prepared for ${{ target }}. The exact text sent was not saved for this one.`}
            {detail?.detailTruncated ? <> {gt`Too long to show in full.`}</> : null}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {detail === null ? (
            <Pending state={props.detail as ContextDetailState} />
          ) : (
            <div className="flex flex-col gap-3">
              {tabs.length > 1 ? (
                <div role="tablist" className="flex min-w-0 flex-wrap items-center gap-0.5">
                  {tabs.map((candidate) => (
                    <button
                      key={candidate.id}
                      type="button"
                      role="tab"
                      aria-selected={shown === candidate.id}
                      onClick={() => setTab(candidate.id)}
                      className={cn(
                        "rounded-sm px-2 py-0.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        shown === candidate.id
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {candidate.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {shown === "text" ? (
                text ? (
                  <ContextText text={text} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    <T>Nothing was saved for this one.</T>
                  </p>
                )
              ) : shown === "messages" ? (
                <div role="tabpanel" className="max-h-[50vh] overflow-auto text-sm">
                  <ul className="flex flex-col gap-1.5">
                    {carried?.messages.map((message, index) => (
                      // oxlint-disable-next-line react/no-array-index-key -- a fixed list with no ids
                      <li key={index} className="flex min-w-0 items-baseline gap-2">
                        <span className="w-12 shrink-0 text-xs text-muted-foreground">
                          {message.role === "user" ? <T>You</T> : <T>Agent</T>}
                        </span>
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate",
                            message.sent === false && "text-muted-foreground line-through",
                          )}
                        >
                          {message.preview || "…"}
                        </span>
                        {message.sent === false ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            <T>not sent</T>
                          </span>
                        ) : null}
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {formatBytes(message.bytes)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {carried?.moreMessages ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      <T>
                        and <Var>{carried.moreMessages}</Var> more
                      </T>
                    </p>
                  ) : null}
                </div>
              ) : (
                <div role="tabpanel" className="flex flex-col gap-2 text-sm">
                  <p>
                    {leftOut === 0
                      ? gt`Nothing was left out.`
                      : gt`${{ count: leftOut ?? 0 }} older items did not fit and were left out.`}
                  </p>
                  {carried?.firstOmitted ? (
                    <p className="min-w-0 truncate text-muted-foreground">
                      <T>First:</T> {carried.firstOmitted.preview || carried.firstOmitted.type}
                    </p>
                  ) : null}
                  {carried?.lastOmitted ? (
                    <p className="min-w-0 truncate text-muted-foreground">
                      <T>Last:</T> {carried.lastOmitted.preview || carried.lastOmitted.type}
                    </p>
                  ) : null}
                  {leftOut === 0 ? null : (
                    <p className="text-xs text-muted-foreground">
                      {gt`${{ target }} can still look them up in this chat when it needs them.`}
                    </p>
                  )}
                </div>
              )}
              <p className="flex min-w-0 flex-wrap justify-between gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                <span className="min-w-0">{why}</span>
                {leftOut !== null && total > 0 ? (
                  <span className="shrink-0 tabular-nums">
                    {leftOut === 0
                      ? gt`Nothing left out`
                      : gt`Kept ${{ percent: Math.round((sentMessages / total) * 100) }}% of the conversation · ${{ kept: sentMessages }} of ${{ total }} items`}
                  </span>
                ) : null}
              </p>
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          {detail !== null && text ? <CopyTextButton text={text} /> : null}
          <Button type="button" onClick={props.onClose}>
            <T>Close</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function CompactionKeptDialog(props: {
  readonly open: boolean;
  readonly onClose: () => void;
  /** Who compacted, as the app names the provider. Null when unknown. */
  readonly provider: string | null;
  readonly before: string | null;
  readonly after: string | null;
  /** The summary, a load state, or null when the provider shared none. */
  readonly summary: string | ContextDetailState | null;
}) {
  const gt = useGT();
  const { provider, before, after, summary } = props;
  const sizes =
    before !== null && after !== null
      ? gt`Before: ${{ before }} tokens. After: ${{ after }}.`
      : null;
  let body: ReactNode;
  if (summary === null) {
    body = (
      <p className="text-sm text-muted-foreground select-text">
        {provider === null
          ? gt`The agent compacts its own history and does not share the summary.`
          : gt`${{ provider }} compacts its own history and does not share the summary.`}
        {sizes ? <> {sizes}</> : null}
      </p>
    );
  } else if (typeof summary === "string") {
    body = <ContextText text={summary} />;
  } else {
    body = <Pending state={summary} />;
  }
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {provider === null ? gt`What was kept` : gt`What ${{ provider }} kept`}
          </DialogTitle>
          <DialogDescription>
            {summary === null
              ? gt`Older messages were replaced by a summary to free up room.`
              : (sizes ?? gt`The summary that replaced the older messages.`)}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>{body}</DialogPanel>
        <DialogFooter>
          {typeof summary === "string" ? <CopyTextButton text={summary} /> : null}
          <Button type="button" onClick={props.onClose}>
            <T>Close</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
