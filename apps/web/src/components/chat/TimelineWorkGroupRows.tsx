import { TimelinePendingApprovalRow } from "./TimelinePendingApprovalRow";
import {
  toolGroupSummaryIconName,
  workEntryIconName,
} from "@t3tools/client-runtime/work-log/entry-icon";
import {
  WorkLogChips,
  WorkLogList,
  WorkLogMarker,
  WorkLogRail,
  WorkLogRow,
  useWorkLogRailEnds,
} from "./WorkLog";
import {
  workLogChips,
  workLogEntryMarker,
  workLogMarker,
  workLogMarkerLane,
  type WorkLogMarkerKind,
} from "@t3tools/client-runtime/work-log/thinking-log";
import { BlurSwap } from "../ui/blur-swap";
import {
  StackedWorkLogRail,
  ViewCodeAgentWorkGroup,
  WorkLogToolGlyph,
  useWorkLogFileOpener,
} from "./viewcodeWorkLogRows";
import type { WorktreeSetupSnapshot } from "@t3tools/contracts/worktreeSetup";
import {
  liveThoughtLine,
  resolveViewedImageAsset,
  workEntriesViewedImagePaths,
} from "@t3tools/client-runtime/work-log/presentation";
import { resolveWorkGroupScrollAnchor } from "@t3tools/client-runtime/work-log/scroll-anchor";
import { useAssetUrls } from "~/assets/assetUrls";
import { useStableCallback } from "~/hooks/useStableCallback";
import { observeResize } from "~/lib/observeResize";
import { tickTextContent } from "~/lib/tickTextContent";
import { observeVisibleAnimation } from "../../lib/visibleAnimation";
import { T, useGT, useMessages, plural, part } from "gt-react";
import { memo, use, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LegendList, type LegendListRef } from "@legendapp/list/react";
import { workEntryDisplayIndicatesToolFailure } from "../../session-logic";
import ChatMarkdown from "../ChatMarkdown";
import { escapeAsterisksOutsideMath } from "~/markdown/wordsHast";
import { assetMediaActionsSource } from "./ChatMarkdownMedia";
import { ChevronDownIcon, ChevronRightIcon, Minimize2Icon } from "lucide-react";
import { Button } from "../ui/button";
import { getVirtualizedScrollFadeClassName } from "../ui/scroll-area";
import {
  liveWorkEntryLabel,
  resolveWorkGroupScrollIndex,
  shouldFollowWorkGroupAppend,
  timelineRowSpanIndices,
  workEntryIsVisibleInGroup,
  type MessagesTimelineRow,
} from "./MessagesTimeline.logic";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { WorktreeSetupCard } from "./WorktreeSetupCard";
import { cn } from "~/lib/utils";
import { textDirection, type TextDirection } from "~/textDirection";
import {
  SelectedTimelineRowIdsCtx,
  TimelineRowCtx,
  TimelineRowActivityCtx,
  WorkGroupViewCtx,
  type WorkGroupViewedImage,
  type TimelineWorkEntry,
  type TimelineRow,
} from "./timelineRowContext";
import { ProviderStartingIcon } from "./ProviderStartingIcon";
import { TimelineRowTimestamp, ActivityShimmerOverlay } from "./TimelineRowParts";
import {
  useThreadReadTarget,
  threadReadLabel,
  ThreadReadLabel,
  ReasoningTraceContent,
  SimpleWorkEntryRow,
} from "./TimelineWorkEntryRow";
import {
  sliceThoughtPreviewSource,
  thoughtPreviewDirection,
  thoughtPreviewMarkdown,
} from "./TimelineWorkEntryRow.logic";
import { formatWorkingTimerNow } from "./TimelineWorkGroupRows.logic";
import { useMcpServerIcon } from "./McpServerIconsContext";

export const WorkGroupSection = memo(function WorkGroupSection({
  anchorKey,
  groupedEntries,
  isExpandedToolGroup,
  displayLabel,
}: {
  anchorKey: string;
  groupedEntries: Extract<MessagesTimelineRow, { kind: "work" }>["groupedEntries"];
  isExpandedToolGroup: boolean;
  displayLabel?: string | undefined;
}) {
  const { workspaceRoot, routeThreadKey } = use(TimelineRowCtx);
  const gt = useGT();
  const nonEmptyEntries = groupedEntries.filter(
    (entry) => entry.itemType !== "reasoning" || workEntryIsVisibleInGroup(entry),
  );

  if (nonEmptyEntries.length === 0) return null;
  if (nonEmptyEntries.every((entry) => entry.agentMessageSent?.kind === "spawn"))
    return <ViewCodeAgentWorkGroup entries={nonEmptyEntries} />;
  if (isExpandedToolGroup && nonEmptyEntries.every((entry) => entry.itemType === "reasoning")) {
    return <ReasoningTraceContent entries={nonEmptyEntries} />;
  }
  if (isExpandedToolGroup) {
    return (
      <ExpandedWorkGroupEntries
        key={`${routeThreadKey}:${anchorKey}`}
        anchorKey={anchorKey}
        entries={nonEmptyEntries}
        groupedEntries={groupedEntries}
        workspaceRoot={workspaceRoot}
      />
    );
  }

  return (
    <section aria-label={gt`Activity`}>
      {nonEmptyEntries.map((workEntry, index) => (
        <StackedWorkLogRail key={workEntry.id} index={index} count={nonEmptyEntries.length}>
          <SimpleWorkEntryRow
            workEntry={workEntry}
            workspaceRoot={workspaceRoot}
            displayLabel={displayLabel}
            groupAnchorKey={anchorKey}
          />
        </StackedWorkLogRail>
      ))}
    </section>
  );
});

function WorkingTimer({ createdAt }: { createdAt: string }) {
  const m = useMessages();
  const { activeThreadEnvironmentId } = use(TimelineRowCtx);
  return (
    <span
      ref={tickTextContent(
        () => formatWorkingTimerNow(createdAt, activeThreadEnvironmentId, m),
        true,
      )}
      className="tabular-nums"
    />
  );
}

const groupedWorkEntryHeight = 28;
const workGroupOverflowAllowance = 2 * groupedWorkEntryHeight;
const workGroupOverflowAllowanceVar = "--work-group-overflow-allowance";

// The thumbnail strip below the group is its own virtualized row, so the gallery an expanded
// entry opens is built from the same entries rather than from the strip's mounted images.
function useWorkGroupViewedImages(
  groupedEntries: ReadonlyArray<TimelineWorkEntry>,
): ReadonlyArray<WorkGroupViewedImage> {
  const { threadRef, workspaceRoot, activeThreadEnvironmentId } = use(TimelineRowCtx);
  const gt = useGT();
  const fallbackName = gt({ context: "fallback name of an image without alt text" })`image`;
  const viewed = threadRef
    ? workEntriesViewedImagePaths(groupedEntries).flatMap((path) => {
        const asset = resolveViewedImageAsset(path, {
          threadId: threadRef.threadId,
          workspaceRoot,
        });
        return asset ? [{ path, asset }] : [];
      })
    : [];
  const environmentId = threadRef?.environmentId ?? activeThreadEnvironmentId;
  const urls = useAssetUrls(
    environmentId,
    viewed.map(({ asset }) => asset.resource),
  );
  return viewed.map(({ path, asset }, index) => {
    const url = urls[index];
    if (!url) return { path, item: null };
    const src = url + asset.srcFragment;
    const name = asset.alt.trim() || fallbackName;
    return {
      path,
      item: {
        src,
        name,
        actionsSource: assetMediaActionsSource({
          environmentId,
          resource: asset.resource,
          kind: "image",
          name: asset.alt || fallbackName,
          src,
          workspaceRoot,
        }),
      },
    };
  });
}

function ExpandedWorkGroupEntries({
  anchorKey,
  entries,
  groupedEntries,
  workspaceRoot,
}: {
  anchorKey: string;
  entries: TimelineWorkEntry[];
  groupedEntries: ReadonlyArray<TimelineWorkEntry>;
  workspaceRoot: string | undefined;
}) {
  const { workGroupViewState: viewState, onToggleWorkEntry } = use(TimelineRowCtx);
  const gt = useGT();
  const [initialScrollIndex] = useState(() =>
    resolveWorkGroupScrollIndex(entries, viewState.scrollPositions.get(anchorKey)),
  );
  const [restoringPosition, setRestoringPosition] = useState(initialScrollIndex !== undefined);
  const alwaysRenderIndices = [
    // Measure the restored row even when an intra-row offset puts its
    // estimated bounds outside the list's small bootstrap render window.
    ...(restoringPosition && initialScrollIndex ? [initialScrollIndex.index] : []),
    ...timelineRowSpanIndices(entries, use(SelectedTimelineRowIdsCtx)),
  ];
  const listRef = useRef<LegendListRef>(null);
  const [expandedContentHeight, setExpandedContentHeight] = useState(0);
  const [fades, setFades] = useState({ top: false, bottom: false, viewportHeight: 0 });
  const [appendState, setAppendState] = useState({ entries, follow: false });
  // Capture the pre-change edge once per incoming array, before new layout
  // metrics arrive. Edge/viewport changes never turn a status update into a follow.
  if (appendState.entries !== entries) {
    setAppendState({
      entries,
      follow:
        fades.viewportHeight > 0 &&
        shouldFollowWorkGroupAppend(appendState.entries, entries, fades.bottom ? Infinity : 0),
    });
  }

  const viewedImages = useWorkGroupViewedImages(groupedEntries);
  const groupView = {
    state: viewState,
    viewedImages,
    onToggleEntry: () => onToggleWorkEntry(anchorKey),
  };
  const updateScrollFades = useStableCallback(() => {
    const element = listRef.current?.getScrollableNode();
    if (!element) return;
    const distanceFromEnd = element.scrollHeight - element.clientHeight - element.scrollTop;
    const viewportHeight = element.clientHeight;
    const top = element.scrollTop > 1;
    const bottom = distanceFromEnd > 1;
    setFades((previous) =>
      previous.top === top &&
      previous.bottom === bottom &&
      previous.viewportHeight === viewportHeight
        ? previous
        : { top, bottom, viewportHeight },
    );
  });

  const handleScroll = () => {
    const state = listRef.current?.getState();
    const position = state && resolveWorkGroupScrollAnchor(state);
    if (position) {
      viewState.scrollPositions.set(anchorKey, {
        entryId: position.rowId,
        offset: position.offsetWithinRow,
      });
    }
    updateScrollFades();
  };

  const handleLoad = () => {
    const list = listRef.current;
    const element = list?.getScrollableNode();
    if (initialScrollIndex && list && element) {
      // Bootstrap can report the restored target before the DOM has applied it.
      // Reconcile once at load, before releasing the measured anchor row.
      const offset = Math.max(
        0,
        Math.min(list.getState().scroll, element.scrollHeight - element.clientHeight),
      );
      if (Math.abs(element.scrollTop - offset) > 1) {
        void list.scrollToOffset({ offset, animated: false });
      }
    }
    setRestoringPosition(false);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the list and its content to set the height limit and scroll fades
  useLayoutEffect(() => {
    const element = listRef.current?.getScrollableNode();
    if (!element) return;
    let hasAllowance = false;
    const setAllowance = (allowed: boolean) => {
      hasAllowance = allowed;
      element.style.setProperty(
        workGroupOverflowAllowanceVar,
        `${allowed ? workGroupOverflowAllowance : 0}px`,
      );
    };
    const overflow = () => element.scrollHeight - element.clientHeight;
    const updateLayout = () => {
      // Fractional zoom can round scrollHeight 1px above clientHeight on content that fits.
      if (!hasAllowance && overflow() <= workGroupOverflowAllowance - 1) setAllowance(true);
      // Content can measure taller with the allowance than without it, so it is checked once
      // applied; otherwise each resize it causes would undo it and the list would never settle.
      if (hasAllowance && overflow() > 1) setAllowance(false);
      updateScrollFades();
    };
    updateLayout();
    const content = element.firstElementChild;
    return observeResize(content ? [element, content] : element, updateLayout);
  }, [updateScrollFades]);

  const renderEntry = ({ item, index }: { item: TimelineWorkEntry; index: number }) => (
    <StackedWorkLogRail key={item.id} index={index} count={entries.length}>
      <SimpleWorkEntryRow workEntry={item} workspaceRoot={workspaceRoot} />
    </StackedWorkLogRail>
  );

  const updateExpandedContentHeight = () => {
    const state = listRef.current?.getState();
    let height = 0;
    for (const entryId of viewState.expandedEntries) {
      if (state?.indexByKey(entryId) === undefined) continue;
      height += Math.max(
        0,
        (state.sizes.get(entryId) ?? groupedWorkEntryHeight) - groupedWorkEntryHeight,
      );
    }
    setExpandedContentHeight(height);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads expanded row sizes from LegendList's measured state after layout
  useLayoutEffect(updateExpandedContentHeight, [entries, updateExpandedContentHeight]);

  return (
    <WorkGroupViewCtx value={groupView}>
      <WorkLogList>
        <LegendList
          ref={listRef}
          data={entries}
          extraData={workspaceRoot}
          keyExtractor={workEntryKey}
          renderItem={renderEntry}
          estimatedItemSize={groupedWorkEntryHeight}
          drawDistance={240}
          recycleItems
          {...(initialScrollIndex ? { initialScrollIndex } : {})}
          maintainScrollAtEnd={
            appendState.follow ? { animated: false, on: { dataChange: true } } : false
          }
          maintainScrollAtEndThreshold={1 / Math.max(1, fades.viewportHeight)}
          {...(alwaysRenderIndices.length > 0
            ? { alwaysRender: { indices: alwaysRenderIndices } }
            : {})}
          maintainVisibleContentPosition
          onLoad={handleLoad}
          onScroll={handleScroll}
          onLayout={updateScrollFades}
          onItemSizeChanged={updateExpandedContentHeight}
          tabIndex={0}
          role="region"
          aria-label={gt`Tool calls`}
          aria-keyshortcuts="Space Shift+Space"
          data-tool-group-scroll
          style={{
            maxHeight: `calc(min(18rem, 50dvh) + ${expandedContentHeight}px + var(${workGroupOverflowAllowanceVar}, 0px))`,
          }}
          className={cn(
            "scrollbar-gutter-stable scroll-py-6 overflow-x-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
            getVirtualizedScrollFadeClassName(fades),
          )}
        />
      </WorkLogList>
    </WorkGroupViewCtx>
  );
}

const workEntryKey = (entry: TimelineWorkEntry) => entry.id;

export function WorkDisclosure({
  expanded,
  loading,
  onToggle,
  agents,
  label,
}: {
  expanded: boolean;
  loading?: boolean;
  onToggle: () => void;
  agents: Extract<TimelineRow, { kind: "turn-fold" }>["agents"];
  label: ReactNode;
}) {
  const gt = useGT();
  const count = agents?.running ?? 0;
  const Chevron = expanded ? ChevronDownIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      data-scroll-anchor-ignore
      onClick={onToggle}
      aria-busy={loading}
      className="flex min-w-0 cursor-pointer select-none items-center gap-1 rounded-md px-1 text-sm leading-relaxed text-muted-foreground tabular-nums transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
    >
      <span>
        {label}
        {!expanded && count > 0 ? (
          <>
            {" "}
            ·{" "}
            {gt`${plural({ count }, { one: part`${{ count }} active agent`, other: part`${{ count }} active agents` })}`}
          </>
        ) : null}
      </span>
      <Chevron className="size-3.5 shrink-0" />
    </button>
  );
}

export function WorkingTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "working" }> }) {
  const { isCompacting, isPreparingWorktree, backgroundWorktreeSetup } =
    use(TimelineRowActivityCtx);
  const compacting = row.compacting === true || isCompacting;
  const status = isPreparingWorktree ? (
    <T>Setting up worktree…</T>
  ) : compacting ? (
    <CompactingLabel createdAt={row.createdAt} />
  ) : null;
  // ViewCode thinking log: the log's header. The verb shimmers while the agent works and the
  // counter stays muted; the rail hangs from it down through the turn's steps.
  return (
    <WorkLogRail ends={{ above: false, below: row.continuesWorkLog === true }}>
      <WorkLogRow
        marker="header"
        label={
          status !== null ? (
            <span
              ref={observeVisibleAnimation}
              className="relative block w-fit overflow-hidden whitespace-nowrap text-muted-foreground"
            >
              {status}
              <ActivityShimmerOverlay>{status}</ActivityShimmerOverlay>
            </span>
          ) : row.createdAt ? (
            <span className="flex min-w-0 items-baseline gap-1.5 tabular-nums">
              <WorkingVerb>
                <T>Working for</T>
              </WorkingVerb>
              <span className="text-muted-foreground">
                <WorkingTimer createdAt={row.createdAt} />
              </span>
            </span>
          ) : (
            <WorkingVerb>
              <T>Working</T>
            </WorkingVerb>
          )
        }
        trailing={
          backgroundWorktreeSetup ? (
            <BackgroundWorktreeSetupChip snapshot={backgroundWorktreeSetup} />
          ) : null
        }
      />
    </WorkLogRail>
  );
}

function WorkingVerb({ children }: { children: ReactNode }) {
  return (
    <span
      ref={observeVisibleAnimation}
      className="relative overflow-hidden whitespace-nowrap text-foreground"
    >
      {children}
      <ActivityShimmerOverlay className={LIVE_SHIMMER_BAND}>{children}</ActivityShimmerOverlay>
    </span>
  );
}

function BackgroundWorktreeSetupChip({ snapshot }: { snapshot: WorktreeSetupSnapshot }) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const terminalId = snapshot.setupScript?.terminalId ?? null;
  const openTerminal = ctx.onOpenWorktreeSetupTerminal;
  const onOpenTerminal = openTerminal && terminalId ? () => openTerminal(terminalId) : null;
  const scriptName = snapshot.setupScript?.name ?? gt`Setup script`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost-muted"
            size="micro"
            className="ml-auto min-w-0 shrink-0"
            aria-label={gt`Background setup is still running: ${{ scriptName }}. Show setup progress.`}
          />
        }
      >
        <Spinner className="size-3 shrink-0" />
        <span className="truncate">
          <T>Background setup</T>
        </span>
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end" width="lg" padding="compact">
        <WorktreeSetupCard
          environmentId={ctx.activeThreadEnvironmentId}
          snapshot={snapshot}
          embedded
          onCancel={null}
          onWorkLocally={null}
          onOpenTerminal={onOpenTerminal}
        />
      </PopoverPopup>
    </Popover>
  );
}

function CompactingLabel({ createdAt }: { createdAt: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Minimize2Icon aria-hidden="true" className="size-3" />
      {createdAt ? (
        <span>
          <T>
            Compacting for <WorkingTimer createdAt={createdAt} />
          </T>
        </span>
      ) : (
        <T>Compacting…</T>
      )}
    </span>
  );
}

export function ThinkingTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "thinking" }> }) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const m = useMessages();
  const {
    isCompacting,
    isPreparingWorktree,
    liveAnswerPreview,
    providerStartingLabel,
    providerStarting,
  } = use(TimelineRowActivityCtx);
  if (isPreparingWorktree || isCompacting) return <WorkLogRow label="" />;
  // A failed group keeps this disclosure while an approval waits, but nothing is thinking then.
  const live = ctx.pendingApprovals.size === 0;
  const label =
    (providerStartingLabel === null ? null : m(providerStartingLabel)) ??
    row.label ??
    liveAnswerPreview ??
    gt`Thinking`;
  const activity = (
    <LiveActivityRow
      label={label}
      dir={textDirection(label)}
      marker="dot"
      iconNode={
        providerStarting === null ? undefined : (
          <ProviderStartingIcon
            environmentId={ctx.activeThreadEnvironmentId ?? null}
            instanceId={providerStarting.instanceId}
            driver={providerStarting.driver}
          />
        )
      }
      active={live}
    />
  );
  const { groupId } = row;
  if (groupId === undefined) return activity;
  return (
    <button
      type="button"
      className="group/live-work flex min-h-6 w-full max-w-full cursor-pointer items-center rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
      aria-expanded={row.expanded === true}
      onClick={() => ctx.onToggleWorkGroup(groupId, row.id)}
    >
      {activity}
    </button>
  );
}

/** The live label reads darkest; its shimmer band lifts it toward the background. */
const LIVE_SHIMMER_BAND = "text-muted-foreground";

/** ViewCode thinking log: the step running now, a spinner on the rail and a shimmer on its label. */
function LiveActivityRow({
  label,
  dir,
  marker,
  toolGlyph,
  iconNode,
  swapKey,
  failed = false,
  active = false,
}: {
  label: ReactNode;
  /** The direction of a label the agent wrote. */
  dir?: TextDirection | undefined;
  marker: WorkLogMarkerKind;
  /** An integration's own icon, shown in place of the marker once the step settles. */
  toolGlyph?: ReactNode;
  /** Replaces the marker even while live, such as the provider a run is starting. */
  iconNode?: ReactNode;
  /** The live step's identity: a new step cuts the label and softens the next one in. */
  swapKey?: string;
  failed?: boolean;
  active?: boolean;
}) {
  const gt = useGT();
  const animated = active && !failed;
  const rowMarker = failed ? "dead-end" : animated ? "live" : marker;
  return (
    <div
      ref={animated ? observeVisibleAnimation : undefined}
      className="relative min-h-6 w-full max-w-full min-w-0 text-sm leading-relaxed"
    >
      <WorkLogRow
        live={animated}
        marker={rowMarker}
        icon={
          iconNode ? (
            <span className="flex size-4 items-center justify-center">{iconNode}</span>
          ) : failed ? (
            <span role="img" aria-label={gt`Tool call failed`} className="flex">
              <WorkLogMarker kind="dead-end" />
            </span>
          ) : animated ? undefined : (
            toolGlyph
          )
        }
        lane={rowMarker === "dead-end" ? "branch-start" : "main"}
        label={
          <BlurSwap
            swapKey={swapKey ?? ""}
            render={
              <span
                className="relative block w-fit max-w-full overflow-hidden truncate"
                dir={dir}
              />
            }
          >
            {label}
            {animated ? (
              <ActivityShimmerOverlay className={LIVE_SHIMMER_BAND}>{label}</ActivityShimmerOverlay>
            ) : null}
          </BlurSwap>
        }
      />
    </div>
  );
}

export function LiveWorkEntryTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "work-live" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const serverIcon = useMcpServerIcon(row.entry.toolSource?.key);
  const gt = useGT();
  const m = useMessages();
  const ends = useWorkLogRailEnds();
  const openFile = useWorkLogFileOpener();
  const threadTarget = useThreadReadTarget(
    row.entry,
    ctx.activeThreadEnvironmentId,
    ctx.threadRef !== null,
  );
  const label = liveWorkEntryLabel(row.entry, ctx.workspaceRoot, row.active, m, ctx.windowsHost);
  const threadLabel = threadReadLabel(label, row.entry, threadTarget, m);

  const item = row.entry.projectedItem?.item;
  const pendingApproval =
    item?.type === "approval_request" ? ctx.pendingApprovals.get(item.requestId) : undefined;
  if (pendingApproval) return <TimelinePendingApprovalRow approval={pendingApproval} />;

  const failed = workEntryDisplayIndicatesToolFailure(row.entry);
  const thoughtLine =
    row.thought && !row.expanded
      ? liveThoughtLine(row.thought.detail ?? "", sliceThoughtPreviewSource)
      : "";
  const thoughtIsStatus = thoughtLine !== "" && row.entry === row.thought;
  const thoughtPreview =
    !thoughtIsStatus && row.entry.itemType === "reasoning"
      ? sliceThoughtPreviewSource(row.entry.detail ?? label)
      : null;
  const toolIcon = row.entry.toolIcon ?? row.entry.toolSource?.icon ?? serverIcon;

  return (
    <>
      <button
        type="button"
        className={cn(
          "group/live-work flex w-full max-w-full cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
          thoughtLine ? "flex-col items-start" : "min-h-6 items-center",
        )}
        aria-label={
          failed
            ? gt`${{ label: `${thoughtLine ? `${thoughtLine} ` : ""}${threadLabel?.text ?? label}` }}, tool call failed`
            : undefined
        }
        aria-expanded={row.expanded}
        onClick={() => ctx.onToggleWorkGroup(row.groupId, row.id)}
      >
        {thoughtLine ? (
          <WorkLogRail ends={{ above: ends.above, below: true }}>
            <WorkLogRow
              marker="dot"
              label={
                <span className="line-clamp-4 w-fit text-start" dir={textDirection(thoughtLine)}>
                  <ChatMarkdown
                    inline
                    text={escapeAsterisksOutsideMath(thoughtLine)}
                    cwd={ctx.markdownCwd}
                    parseRawHtml={false}
                    extensions={thoughtPreviewMarkdown(gt`Thought`, "text")}
                  />
                </span>
              }
              wrapLabel
            />
          </WorkLogRail>
        ) : null}
        <WorkLogRail ends={{ above: ends.above || thoughtLine !== "", below: ends.below }}>
          <LiveActivityRow
            label={
              thoughtIsStatus ? (
                row.active ? (
                  gt`Thinking`
                ) : (
                  gt`Thought`
                )
              ) : thoughtPreview !== null ? (
                <ChatMarkdown
                  inline
                  text={thoughtPreview}
                  cwd={ctx.markdownCwd}
                  parseRawHtml={false}
                  extensions={
                    row.active
                      ? thoughtPreviewMarkdown(gt`Thinking`)
                      : thoughtPreviewMarkdown(gt`Thought`)
                  }
                />
              ) : threadLabel ? (
                <ThreadReadLabel label={threadLabel} linked={false} />
              ) : (
                label
              )
            }
            dir={thoughtPreview === null ? undefined : thoughtPreviewDirection(thoughtPreview)}
            marker={workLogEntryMarker(row.entry)}
            toolGlyph={
              toolIcon ? (
                <WorkLogToolGlyph icon={toolIcon} fallbackName={workEntryIconName(row.entry)} />
              ) : undefined
            }
            swapKey={row.entry.id}
            failed={failed}
            active={row.active}
          />
        </WorkLogRail>
      </button>
      {/* Chips sit outside the toggle so each one is its own control. */}
      <WorkLogChips
        chips={workLogChips(row.groupedEntries)}
        live={row.active}
        standalone
        theme={ctx.resolvedTheme}
        onOpenFile={openFile}
      />
    </>
  );
}

export function WorkGroupToggleTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "work-toggle" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const serverIcon = useMcpServerIcon(row.toolSourceKey);
  const openFile = useWorkLogFileOpener();
  const marker = workLogMarker({ failed: row.hasFailure, kind: row.summaryKind });
  const toolIcon = row.toolIcon ?? serverIcon;
  const toggle = () => ctx.onToggleWorkGroup(row.groupId, row.id);
  return (
    <WorkLogRow
      role="button"
      tabIndex={0}
      aria-label={row.hasFailure ? gt`${{ label: row.summary }}, tool call failed` : row.summary}
      aria-expanded={row.expanded}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        }
      }}
      marker={marker}
      lane={workLogMarkerLane(marker) === "branch" ? "branch-start" : "main"}
      icon={
        toolIcon && marker !== "dead-end" ? (
          <WorkLogToolGlyph
            icon={toolIcon}
            fallbackName={row.toolSurface ?? toolGroupSummaryIconName(row.summaryKind)}
          />
        ) : undefined
      }
      label={<span className="block truncate">{row.summary}</span>}
      trailing={
        <TimelineRowTimestamp createdAt={row.createdAt} timestampFormat={ctx.timestampFormat} />
      }
    >
      <WorkLogChips chips={row.chips} theme={ctx.resolvedTheme} onOpenFile={openFile} />
    </WorkLogRow>
  );
}
