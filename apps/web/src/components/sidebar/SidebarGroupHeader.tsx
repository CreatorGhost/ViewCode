import { ChevronDownIcon } from "lucide-react";
import { memo } from "react";

import { cn } from "~/lib/utils";

/** A foldable group of chats ("Pinned", "Needs you"): its name, how many, and the fold. */
export const SidebarGroupHeader = memo(function SidebarGroupHeader(props: {
  /** The fold's preference key, handed back on toggle. */
  id: string;
  label: string;
  count: number;
  expanded: boolean;
  onToggle: (id: string, expanded: boolean) => void;
}) {
  const { expanded, id, onToggle } = props;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      data-testid="sidebar-group-header"
      data-thread-selection-safe
      onClick={() => onToggle(id, !expanded)}
      className="mt-3 flex h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-medium text-sidebar-muted-foreground outline-none hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      <span className="font-normal tabular-nums">{props.count}</span>
      <ChevronDownIcon
        aria-hidden
        className={cn("size-3 shrink-0 opacity-70 transition-transform", !expanded && "-rotate-90")}
      />
    </button>
  );
});
