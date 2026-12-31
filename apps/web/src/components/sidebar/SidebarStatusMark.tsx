import { LoaderCircleIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Spinner } from "../ui/spinner";

/** What a sidebar row's status column shows in place of its time. */
export type SidebarStatusMarkKind = "question" | "approval" | "working" | "failed" | "done";

const TONE: Record<Exclude<SidebarStatusMarkKind, "working">, string> = {
  question: "text-warning-foreground",
  approval: "text-warning-foreground",
  failed: "text-destructive-foreground",
  done: "text-success-foreground",
};

const CUT = {
  fill: "none",
  stroke: "var(--sidebar)",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function SidebarStatusMark(props: {
  kind: SidebarStatusMarkKind;
  label: string;
  size?: "xs" | "sm";
  /** Draws "working" without motion, beside a mark on the same row that already spins. */
  still?: boolean;
}) {
  const { kind, label, size = "sm" } = props;
  if (kind === "working") {
    return props.still ? (
      <LoaderCircleIcon
        role="img"
        aria-label={label}
        className={cn("shrink-0 text-info", size === "xs" ? "size-3" : "size-3.5")}
      />
    ) : (
      <Spinner size={size} tone="info" aria-label={label} />
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
      data-sidebar-status={kind}
      className={cn("shrink-0", size === "xs" ? "size-3" : "size-3.5", TONE[kind])}
    >
      {kind === "approval" ? (
        <path
          d="M12 1.5 21 4.700v6.800c0 5.300-3.700 9.200-9 11-5.300-1.800-9-5.700-9-11V4.700z"
          fill="currentColor"
        />
      ) : (
        <circle cx="12" cy="12" r="11" fill="currentColor" />
      )}
      {kind === "question" ? (
        <path
          d="M9.200 9.300a2.900 2.900 0 1 1 4 2.700c-.8.400-1.200.9-1.200 1.800M12 17.300v.01"
          {...CUT}
        />
      ) : kind === "approval" ? (
        <path d="M12 7.300v5.400M12 16.500v.01" {...CUT} />
      ) : kind === "failed" ? (
        <path d="m8.800 8.800 6.400 6.400M15.200 8.800l-6.400 6.400" {...CUT} />
      ) : (
        <path d="m7.600 12.400 3 3 5.800-6.300" {...CUT} />
      )}
    </svg>
  );
}
