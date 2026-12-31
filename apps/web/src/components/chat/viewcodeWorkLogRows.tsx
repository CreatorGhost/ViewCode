import type { ToolActivityIcon } from "@t3tools/contracts/providerRuntime";
import { use, useState, type ReactNode } from "react";
import { useRightPanelStore } from "../../rightPanelStore";
import { OutgoingAgentMessageCard } from "./AgentMessageCard";
import { SpawnedAgentRows } from "./SpawnedAgentRows";
import type { WorkEntryIconName } from "@t3tools/client-runtime/work-log/entry-icon";
import { ToolActivityIconView } from "./TimelineToolActivityIcon";
import { WorkLogRail, useWorkLogRailEnds } from "./WorkLog";
import { TimelineRowCtx, type TimelineWorkEntry } from "./timelineRowContext";

/**
 * ViewCode thinking-log pieces the upstream timeline rows share: the rail through stacked rows,
 * file chips that open in the side panel, and agent-to-agent cards in place of tool rows.
 */

function workspaceRelativeFilePath(path: string, workspaceRoot: string | undefined): string {
  const normalized = path.replaceAll("\\", "/");
  const root = workspaceRoot?.replaceAll("\\", "/").replace(/\/+$/, "");
  if (root && normalized.startsWith(`${root}/`)) return normalized.slice(root.length + 1);
  return normalized.replace(/^\.\//, "");
}

/** Chips open their file in the side panel, as file links in messages do. */
export function useWorkLogFileOpener() {
  const { threadRef, workspaceRoot } = use(TimelineRowCtx);
  if (!threadRef) return undefined;
  return (path: string) =>
    useRightPanelStore
      .getState()
      .openFile(threadRef, workspaceRelativeFilePath(path, workspaceRoot));
}

/** An integration's own icon (a site favicon, an app logo) on the rail in place of a dot. */
export function WorkLogToolGlyph({
  icon,
  fallbackName,
}: {
  icon: ToolActivityIcon;
  fallbackName: WorkEntryIconName;
}) {
  return (
    <span className="flex size-4 items-center justify-center">
      <ToolActivityIconView
        icon={icon}
        fallbackName={fallbackName}
        className="block size-3.5 shrink-0 stroke-2"
        muted
      />
    </span>
  );
}

/** Rows stacked in one timeline item keep the rail running between them. */
export function StackedWorkLogRail({
  index,
  count,
  children,
}: {
  index: number;
  count: number;
  children: ReactNode;
}) {
  const ends = useWorkLogRailEnds();
  return (
    <WorkLogRail ends={{ above: index > 0 || ends.above, below: index < count - 1 || ends.below }}>
      {children}
    </WorkLogRail>
  );
}

/** Messages this agent sent to others: started agents as rows, other messages as cards. */
export function ViewCodeAgentWorkGroup({ entries }: { entries: ReadonlyArray<TimelineWorkEntry> }) {
  const ctx = use(TimelineRowCtx);
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const context = {
    environmentId: ctx.activeThreadEnvironmentId,
    markdownCwd: ctx.markdownCwd,
    threadRef: ctx.threadRef,
    skills: ctx.skills,
  };
  const sent = entries.flatMap((entry) =>
    entry.agentMessageSent === undefined ? [] : [entry.agentMessageSent],
  );
  return sent.every((message) => message.kind === "spawn") ? (
    <SpawnedAgentRows
      rowId={entries[0]?.id ?? "agents"}
      spawns={sent}
      context={context}
      expandedKeys={expandedKeys}
      onToggle={(key) =>
        setExpandedKeys((current) => {
          const next = new Set(current);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        })
      }
    />
  ) : (
    <>
      {sent.map((message) => (
        <OutgoingAgentMessageCard key={message.messageId} sent={message} context={context} />
      ))}
    </>
  );
}
