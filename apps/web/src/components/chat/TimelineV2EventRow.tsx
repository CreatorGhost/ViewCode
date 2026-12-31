import { WorkLogBlock, WorkLogRailThrough } from "./WorkLog";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useAtomValue } from "@effect/atom-react";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { environmentThreadDetails } from "../../state/threads";
import { useAgentControl } from "../../state/agentControl";
import { useAgentControlActions } from "../agents/useAgentControlActions";
import { memo, use, useState } from "react";
import { SubagentElapsed, V2LifecycleRow } from "./V2LifecycleRow";
import { SpawnedAgentLog } from "./SpawnedAgentLog";
import { FeedbackRequestCard } from "./FeedbackRequestCard";
import { HandoffRequestCard } from "./HandoffRequestCard";
import { LinkRequestCard } from "./LinkRequestCard";
import { SecretRequestCard } from "./SecretRequestCard";
import { TimelineRowCtx, type TimelineRow } from "./timelineRowContext";
import { subagentGroupTiming } from "./TimelineV2EventRow.logic";

export function V2EventTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "event" }> }) {
  const ctx = use(TimelineRowCtx);
  const { item, visibility } = row.projectedItem;
  const retryRunId =
    visibility === "local" &&
    item.type === "run_interrupt_result" &&
    item.runId !== null &&
    ctx.retryableWorkspacePreparationRunIds.has(item.runId)
      ? item.runId
      : null;
  // ViewCode: every spawned agent, alone or in a group, is a step on the rail.
  if (item.type === "subagent") {
    return <V2SubagentGroup key={row.id} row={row} />;
  }
  if (item.type === "secret_request") {
    return (
      <SecretRequestCard
        environmentId={ctx.activeThreadEnvironmentId}
        item={item}
        visibility={visibility}
      />
    );
  }
  if (item.type === "feedback_request") {
    return (
      <FeedbackRequestCard
        environmentId={ctx.activeThreadEnvironmentId}
        item={item}
        visibility={visibility}
      />
    );
  }
  if (item.type === "handoff_request") {
    return (
      <HandoffRequestCard
        environmentId={ctx.activeThreadEnvironmentId}
        item={item}
        visibility={visibility}
      />
    );
  }
  if (item.type === "link_request") {
    return (
      <LinkRequestCard
        environmentId={ctx.activeThreadEnvironmentId}
        item={item}
        visibility={visibility}
      />
    );
  }
  const lifecycleRow = (
    <V2LifecycleRow
      environmentId={ctx.activeThreadEnvironmentId}
      item={item}
      resourceSummary={row.resourceSummary}
      stoppedBy={row.stoppedBy}
      runs={ctx.runs}
      onOpenThread={ctx.onOpenThread}
      onRetryWorkspacePreparation={
        retryRunId === null ? undefined : () => ctx.onRetryWorkspacePreparation?.(retryRunId)
      }
    />
  );
  return item.type === "run_interrupt_result" ? (
    <WorkLogBlock continues={row.continuesWorkLog}>{lifecycleRow}</WorkLogBlock>
  ) : (
    lifecycleRow
  );
}

/**
 * ViewCode: the agents a turn spawned, as steps on the thinking log's rail. Each agent's live
 * state comes from the lead's own projection (already loaded for this timeline) and agent
 * control, never from a subscription per child.
 */
const V2SubagentGroup = memo(function V2SubagentGroup({
  row,
}: {
  row: Extract<TimelineRow, { kind: "event" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const groupId = `subagent-group:${row.id}`;
  // Each thread keeps its own view state; a fork sharing this row must not inherit the open group.
  const viewState = ctx.workGroupViewState;
  const [opened, setOpened] = useState(() => ({
    viewState,
    expanded: viewState.expandedEntries.has(groupId),
  }));
  const expanded =
    opened.viewState === viewState ? opened.expanded : viewState.expandedEntries.has(groupId);
  const members = (row.subagents ?? [row.projectedItem]).flatMap(({ item }) =>
    item.type === "subagent" ? [item] : [],
  );
  const parentRef = scopeThreadRef(ctx.activeThreadEnvironmentId, row.projectedItem.item.threadId);
  const liveAgents = useAtomValue(
    environmentThreadDetails.threadAtom(parentRef),
    (thread) => thread?.projection.subagents,
  );
  const control = useAgentControl(ctx.activeThreadEnvironmentId);
  const controlActions = useAgentControlActions();
  const agents = members.map((item) => ({
    item,
    live: liveAgents?.find((agent) => agent.id === item.subagentId) ?? null,
    control: item.childThreadId === null ? undefined : control.get(item.childThreadId),
  }));
  const toggleExpanded = (open: boolean) => {
    ctx.onToggleWorkEntry(row.id);
    if (open) viewState.expandedEntries.add(groupId);
    else viewState.expandedEntries.delete(groupId);
    setOpened({ viewState, expanded: open });
  };
  const childRef = (threadId: ThreadId) => scopeThreadRef(ctx.activeThreadEnvironmentId, threadId);
  return (
    <WorkLogBlock continues={row.continuesWorkLog} follows={row.followsWorkLog}>
      <div data-subagent-group>
        <SpawnedAgentLog
          environmentId={ctx.activeThreadEnvironmentId}
          parentRef={parentRef}
          agents={agents}
          elapsed={
            <SubagentElapsed
              environmentId={ctx.activeThreadEnvironmentId}
              agent={subagentGroupTiming(
                agents.map(({ item, live }) => ({
                  status: live?.status ?? item.status,
                  startedAt: live?.startedAt ?? item.startedAt,
                  completedAt: live?.completedAt ?? item.completedAt,
                })),
              )}
            />
          }
          expanded={expanded}
          onToggleExpanded={toggleExpanded}
          actions={{
            onOpenThread: ctx.onOpenThread,
            onStop: (threadId) => void controlActions.stop(childRef(threadId), "thread"),
            onResume: (threadId) => void controlActions.resume(childRef(threadId), "thread"),
          }}
          cards={
            <div className="relative">
              <WorkLogRailThrough />
              <div className="ms-9 mt-1 mb-1 rounded-lg border border-border/60 bg-card/30 p-1">
                {members.map((item) => (
                  <V2LifecycleRow
                    environmentId={ctx.activeThreadEnvironmentId}
                    key={item.id}
                    item={item}
                    runs={ctx.runs}
                    onOpenThread={ctx.onOpenThread}
                  />
                ))}
              </div>
            </div>
          }
        />
      </div>
    </WorkLogBlock>
  );
});
