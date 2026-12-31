import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { T } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useEnvironmentQuery } from "../state/query";
import { vcsEnvironment } from "../state/vcs";
import { shouldOpenWorkspaceMore, type EnvMode } from "./BranchToolbar.logic";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "./ui/collapsible";

/**
 * The workspace popover's "More": the branch picker, closed until asked for. It opens by itself
 * when the branch in play is not the default, so a choice already made is never hidden.
 */
export function BranchToolbarWorkspaceMore(props: {
  environmentId: EnvironmentId;
  cwd: string;
  envMode: EnvMode;
  draftBranch: string | null;
  children: ReactNode;
}) {
  // The strip's branch chip reads the same status, so this adds no request.
  const status = useEnvironmentQuery(
    vcsEnvironment.status({ environmentId: props.environmentId, input: { cwd: props.cwd } }),
  ).data;
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open =
    toggled ??
    shouldOpenWorkspaceMore({ envMode: props.envMode, status, draftBranch: props.draftBranch });
  return (
    <Collapsible open={open} onOpenChange={setToggled}>
      <CollapsibleTrigger className="group flex items-center gap-1 rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <ChevronRightIcon className="size-3 transition-transform group-data-panel-open:rotate-90 rtl:rotate-180" />
        <T>More</T>
      </CollapsibleTrigger>
      <CollapsiblePanel animate={false}>
        <div className="flex items-center gap-2 pt-1.5 ps-1">
          <span className="shrink-0 text-xs text-muted-foreground">
            <T>Branch</T>
          </span>
          {props.children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
