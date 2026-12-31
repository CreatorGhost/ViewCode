import { useGT } from "gt-react";
import { memo } from "react";

import type { SidebarView } from "../../uiStateStore";
import { cn } from "~/lib/utils";

const VIEWS: ReadonlyArray<SidebarView> = ["inbox", "projects"];

/**
 * Inbox (every chat, by what it wants) or Projects (chats in their folders). The badge counts the
 * chats waiting on the user, in either view.
 */
export const SidebarViewSwitch = memo(function SidebarViewSwitch(props: {
  view: SidebarView;
  needsYou: number;
  onChange: (view: SidebarView) => void;
}) {
  const gt = useGT();
  const { onChange, view } = props;
  const label: Record<SidebarView, string> = {
    inbox: gt({ context: "sidebar view listing every chat by status" })`Inbox`,
    projects: gt`Projects`,
  };
  return (
    <div
      role="group"
      aria-label={gt`Sidebar view`}
      data-sidebar-view-switch={view}
      className="relative grid grid-cols-2 rounded-lg bg-sidebar-foreground/5 p-0.5"
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0.5 start-0.5 w-[calc(50%-0.125rem)] rounded-md bg-background shadow-xs dark:bg-sidebar-foreground/10 transition-transform duration-200 ease-(--ease-drawer) motion-reduce:transition-none",
          view === "projects" && "translate-x-full rtl:-translate-x-full",
        )}
      />
      {VIEWS.map((candidate) => (
        <button
          key={candidate}
          type="button"
          aria-pressed={candidate === view}
          onClick={() => onChange(candidate)}
          className={cn(
            "relative flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-9",
            candidate === view
              ? "text-sidebar-foreground"
              : "text-sidebar-muted-foreground hover:text-sidebar-foreground",
          )}
        >
          {label[candidate]}
          {candidate === "inbox" && props.needsYou > 0 ? (
            <span
              aria-label={gt`${{ count: props.needsYou }} waiting on you`}
              className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-3xs font-semibold text-primary-foreground tabular-nums"
            >
              {props.needsYou}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
});
