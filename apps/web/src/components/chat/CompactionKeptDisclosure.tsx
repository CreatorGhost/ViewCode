// ViewCode: makes a finished compaction row open what the provider kept, in a dialog.
import { turnItemDetailRevision } from "@t3tools/client-runtime/work-log/item-detail";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { ChevronRightIcon } from "lucide-react";
import { useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { useTurnItemDetail, type TurnItemDetailSource } from "../../state/queries";
import { CompactionKeptDialog } from "./ContextSentPanel";
import type { TimelineRow } from "./timelineRowContext";

type CompactionRow = Extract<TimelineRow, { kind: "context-compaction" }>;

export function CompactionKeptDisclosure(props: {
  readonly environmentId: EnvironmentId;
  readonly kept: NonNullable<CompactionRow["kept"]>;
  readonly tokenCounts: CompactionRow["tokenCounts"];
  readonly label: string;
  readonly source: TurnItemDetailSource | undefined;
  /** The row as it is drawn today. */
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const { item } = props.kept;
  const [open, setOpen] = useState(false);
  // An older server still sends the summary with the row; a newer one holds it for this request.
  const fetches = open && item.summaryOmitted === true;
  const detail = useTurnItemDetail(
    fetches
      ? {
          environmentId: props.environmentId,
          threadId: props.kept.sourceThreadId,
          itemId: props.kept.sourceItemId,
          revision: turnItemDetailRevision(item),
        }
      : null,
    props.source,
  );
  const fetched = detail.data?.item;
  const summary =
    item.summaryOmitted !== true
      ? item.summary?.trim() || null
      : fetched?.type === "compaction" && fetched.summary?.trim()
        ? fetched.summary
        : detail.data !== null && detail.data !== undefined
          ? ({ status: "unavailable" } as const)
          : detail.error
            ? ({ status: "error" } as const)
            : ({ status: "loading" } as const);
  const show = () => setOpen(true);
  return (
    <div className="py-1">
      <div
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-label={gt`${{ label: props.label }}. Show what was kept.`}
        onClick={show}
        onKeyDown={(event) => {
          if (
            event.target === event.currentTarget &&
            (event.key === "Enter" || event.key === " ")
          ) {
            event.preventDefault();
            show();
          }
        }}
        className="group/compaction flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md outline-none hover:[&_span]:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="min-w-0 flex-1">{props.children}</div>
        <ChevronRightIcon aria-hidden className="size-3 shrink-0 text-icon-muted opacity-70" />
      </div>
      {open ? (
        <CompactionKeptDialog
          open
          onClose={() => setOpen(false)}
          provider={item.driver === null ? null : (PROVIDER_DISPLAY_NAMES[item.driver] ?? null)}
          before={props.tokenCounts?.before ?? null}
          after={props.tokenCounts?.after ?? null}
          summary={summary}
        />
      ) : null}
    </div>
  );
}
