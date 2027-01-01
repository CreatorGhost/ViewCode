import { FoldFrame } from "./ui/fold-frame";
import { SidebarThreadRowControls } from "./sidebar/SidebarThreadRowControls";
import { readEnvironmentScope, useEnvironmentsWithScope } from "../state/session";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import {
  readViewCodeThreadShell as readThreadShell,
  useSidebarViewCodeThreadShells,
} from "../state/viewcodeThreadShells";
import { useSupportsMultiplePullRequests } from "~/hooks/useSupportsMultiplePullRequests";
import {
  resolveThreadCurrentPullRequestLink,
  resolveThreadPullRequestBadge,
} from "@t3tools/client-runtime/thread-pull-requests";
import { useAtomValue } from "@effect/atom-react";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { closestCenter, DndContext, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import {
  planPinnedReorder,
  resolveSettledThreadTimestamp,
  sortThreads,
} from "@t3tools/client-runtime/state/thread-sort";
import {
  threadSearchMatchKey,
  type EnvironmentThreadSearchMatch,
} from "@t3tools/client-runtime/state/thread-search";
import { searchThreadList } from "@t3tools/client-runtime/state/thread-list";
import { threadCanStartHandoff } from "@t3tools/client-runtime/state/peerLinks";
import { useStore } from "zustand";
import { openThreadHandoffDialog, readCanMoveThreads } from "../state/threadHandoff";
import { canMoveThreadWorkspace, openThreadWorkspaceDialog } from "../state/threadWorkspace";
import { findForMessageMatch, openThreadFindOnQuery } from "./chat/threadFindStore";
import {
  activeSearchResultIndex,
  createSearchHighlight,
  searchResultElementId,
  SidebarRecentSearches,
  type SearchHighlight,
} from "./sidebar/SidebarSearchResults";
import { ViewCodeEnvironmentFilter } from "./sidebar/ViewCodeEnvironmentFilter";
import {
  AGENT_STATUS_GROUP_LABEL,
  countAgentGroups,
  DEFAULT_FOLDER_SORT_ORDER,
  FOLDER_SORT_ORDER_LABEL,
  FOLDER_SORT_ORDERS,
  flattenChatRows,
  hasUnseenCompletion as hasUnseenTurnCompletion,
  resolveAgentStatusGroup,
  sortChatAgents,
  sortFolderChats,
  type AgentGroupCounts,
  type AgentStatusGroup,
  type FolderSortOrder,
} from "@t3tools/client-runtime/state/thread-arrangement";
import {
  arrangeInbox,
  INBOX_GROUPS,
  inboxReturns,
  type InboxGroup,
} from "@t3tools/client-runtime/state/viewcode-inbox";
import {
  childAgentRecordsFromShells,
  type ChildAgentRecord,
} from "@t3tools/client-runtime/state/child-agents";
import type { ViewCodeSidebarThread as EnvironmentThreadShell } from "../state/viewcodeThreadShells";
import {
  parseScopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind, ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import {
  ArchiveIcon,
  BotIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CornerDownRightIcon,
  EllipsisIcon,
  EyeIcon,
  FolderIcon,
  FolderOpenIcon,
  GitBranchIcon,
  MessageSquareIcon,
  MicIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SquarePenIcon,
  TerminalIcon,
  XIcon,
} from "lucide-react";
import { attachListFlip, skipNextListFlip } from "../lib/listFlip";
import { useDictationStore } from "../lib/dictationSession";
import { useVoiceOwnerDictating } from "../speech/voiceInputSession";
import { mSource, part, plural, useGT } from "gt-react";
import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type AnimationEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

const SIDEBAR_LIST_ANIMATION_OPTIONS = { duration: 180, easing: "ease-out" } as const;
// Rows that move between a folder's groups, arrive or leave glide into place. Module scope
// keeps the ref's identity, so React attaches once per list and detaches when it unmounts.
const attachSidebarListAnimation = (node: HTMLElement | null) =>
  node === null ? undefined : attachListFlip(node, SIDEBAR_LIST_ANIMATION_OPTIONS);
import { useParams, useRouter } from "@tanstack/react-router";

import { useRightPanelStore } from "../rightPanelStore";
import { useSplitActions } from "../splitView/useSplitView";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { isElectron } from "../env";
import { m } from "../i18n/messages";
import {
  resolveShortcutCommand,
  shortcutLabelForCommand,
  threadJumpCommandForIndex,
  threadJumpIndexFromCommand,
  threadTraversalDirectionFromCommand,
} from "../keybindings";
import { isInsideKeybindingCapture } from "../shortcuts/dispatcher";
import { useSearchQueryHistoryStore } from "../searchQueryHistoryStore";
import { isTerminalFocused, restoreFocusOnThreadReenter } from "../lib/terminalFocus";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { deriveProjectIdentity } from "../projectIdentity";
import { projectAccentClassName, projectIconColorClassName } from "../projectIconColors";
import { resolveProjectGroupColor } from "../projectColor.logic";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { isMacPlatform } from "~/lib/utils";
import { useOpenPrLink } from "../lib/openPullRequestLink";
import { releaseComposerDraftUploads } from "../lib/composerDraftUploads";
import { readLocalApi } from "../localApi";
import { useSidebarPendingFileDropStore } from "../sidebarPendingFileDropStore";
import {
  projectGroupsSpanEnvironments,
  type SidebarProjectSnapshot,
} from "../sidebarProjectGrouping";
import {
  legacyProjectCwdPreferenceKey,
  resolveProjectExpanded,
  useUiStateStore,
  type SidebarView,
} from "../uiStateStore";
import {
  getThreadKeysToDeselectAfterDelete,
  useThreadSelectionStore,
} from "../threadSelectionStore";
import { useThreadActions } from "../hooks/useThreadActions";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { isCommandPaletteOpen, openCommandPalette } from "../commandPaletteBus";
import { startNewThreadFromContext } from "../lib/chatThreadActions";
import { useClientSettings } from "../hooks/useSettings";
import { namedClipboardTarget, useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { useNowMinute } from "../hooks/useNowMinute";
import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";
import { useAllEnvironmentProjectSnapshotsReady, useProjects } from "../state/entities";
import { environmentServerConfigsAtom, primaryServerKeybindingsAtom } from "../state/server";
import { vcsEnvironment } from "../state/vcs";
import { threadEnvironment } from "../state/threads";
import { useEnvironmentQuery } from "../state/query";
import { useThreadSearch } from "../state/queries";
import { useAtomCommand } from "../state/use-atom-command";
import {
  buildThreadRouteParams,
  resolveActiveThreadRouteRef,
  resolveThreadRouteTarget,
} from "../threadRoutes";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import type { ViewCodeSidebarThread as SidebarThreadSummary } from "../state/viewcodeThreadShells";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { cn } from "~/lib/utils";
import { EnvironmentMachineIcon } from "./EnvironmentMachineIcon";
import { ProjectEnvironmentBadge } from "./ProjectEnvironmentBadge";
import { buildThreadActionMenuItems, canMarkLatestRunUnread } from "./threadActionMenu.logic";
import {
  openImportSessionsDialog,
  openRemoveImportedSessionsDialog,
} from "./agentSessions/AgentSessionDialogsHost";
import {
  agentTimeLabel,
  archiveSelectedThreadEntries,
  buildBulkTitleRegenerationContextMenuItem,
  buildBulkUnpinContextMenuItem,
  compactSidebarTimeLabel,
  deleteSelectedThreadEntries,
  filterSidebarProjectScopeItems,
  firstValidTimestampMs,
  hasUnseenCompletion,
  isSidebarNestedLinkClick,
  isTrailingDoubleClick,
  orderItemsByPreferredIds,
  reduceSidebarProjectScopeMenuState,
  resolveAdjacentThreadId,
  resolveSidebarRowAccessibility,
  resolveSidebarThreadStatus,
  type SidebarThreadStatus,
  searchSidebarThreads,
  shouldCreateNewThreadInCurrentProject,
  sortPinnedThreadsForSidebar,
  useRetainedValue,
  useSidebarRowSubscriptionLease,
  useThreadJumpHintsVisible,
  isSidebarListedThread,
  sidebarParentThreadKey,
} from "./Sidebar.logic";
import { resolveLocalCheckoutBranchMismatch } from "./BranchToolbar.logic";
import { SidebarPointerSensor } from "./Sidebar.pointer";
import {
  archiveSettledTrees,
  collectSidebarTreeThreads,
  filterSidebarFolderSections,
  isSidebarThreadPinnedOnTop,
  isSidebarThreadSettled,
  archiveTakesAgents,
  partitionSidebarFolderNodes,
  settledArchiveTrees,
  settledGroupPreferenceKey,
  type SidebarFolderSections,
} from "./sidebar/sidebarFolderSections.logic";
import {
  buildSidebarThreadTree,
  sidebarAutoExpandedLeadKeys,
  sidebarThreadAncestorKeys,
  type SidebarThreadRowEntry,
  type SidebarThreadTreeNode,
} from "./sidebar/sidebarThreadTree";
import {
  ThreadPullRequestBadgeControl,
  ThreadPullRequestsMiniList,
  prStatusIndicator,
  terminalStatusFromRunningIds,
  type TerminalStatusIndicator,
  useLinkedThreadPullRequest,
} from "./ThreadStatusIndicators";
import { ProjectFavicon, type ProjectFaviconProject } from "./ProjectFavicon";
import { ThreadSearchMatchExcerpt } from "./ThreadSearchMatch";
import { makeWorkspaceFileDropHandlers } from "./chat/workspaceFileDrop";
import { ProviderInstanceIcon } from "./chat/ProviderInstanceIcon";
import { getTriggerDisplayModelName } from "./chat/providerIconUtils";
import {
  deriveProviderEntriesByEnvironment,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../providerInstances";
import { useThreadRunningTerminalIds } from "../state/terminalSessions";
import { stackedThreadToast, toastManager } from "./ui/toast";
import { Button, InlineButton } from "./ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxSearchInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxTrigger,
  useComboboxFilter,
} from "./ui/combobox";
import { SidebarContent, SidebarGroup, useSidebar } from "./ui/sidebar";
import { SidebarProjectHoverCard } from "./sidebar/SidebarProjectHoverCard";
import { threadStatusLabel } from "./sidebar/sidebarHoverCard.logic";
import { SidebarChromeFooter, SidebarChromeHeader } from "./sidebar/SidebarChrome";
import { SidebarHeaderIconButton, SidebarThreadHeader } from "./sidebar/SidebarThreadHeader";
import { SidebarGroupHeader } from "./sidebar/SidebarGroupHeader";
import { SidebarStatusMark, type SidebarStatusMarkKind } from "./sidebar/SidebarStatusMark";
import { SidebarViewSwitch } from "./sidebar/SidebarViewSwitch";
import { rockBotChatsForRoute } from "./rockbot/rockBotChats.logic";
import { useOpenRockBot } from "./rockbot/useOpenRockBot";
import { ViewCodeActiveDraftRow } from "./sidebar/ViewCodeActiveDraftRow";
import { resolveViewCodeActiveDraft } from "./sidebar/viewCodeActiveDraft.logic";
import { SidebarNewMenu } from "./sidebar/SidebarNewMenu";
import { useSwitchProjectScope } from "./sidebar/useSwitchProjectScope";
import { useSidebarProjectGroups } from "./sidebar/useSidebarProjectGroups";
import { useUpdateProjectGroup } from "./sidebar/useUpdateProjectGroup";
import { openProjectColorDialog } from "./ProjectColorPicker";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "./ui/tooltip";
import { MiddleTruncate } from "./ui/middle-truncate";
import {
  composerDraftHasUserContent,
  DraftId,
  useComposerDraftStore,
  useThreadHasUnsentDraft,
  type ComposerThreadDraftState,
  type DraftSessionState,
} from "../composerDraftStore";
export { sidebarProviderEntriesAtom } from "./sidebar/sidebarProviderEntries";

// Search unmounts the drag context while its owning Sidebar remains mounted.
function SidebarDragLifecycle({ onUnmount }: { onUnmount: () => void }) {
  useLayoutEffect(() => onUnmount, [onUnmount]);
  return null;
}

// Restarts each terminal pulse at the same moment, so the sidebar's pulses beat together.
function synchronizeTerminalPulse(event: AnimationEvent<SVGSVGElement>) {
  if (event.animationName !== "status-pulse") return;
  for (const animation of event.currentTarget.getAnimations()) {
    if ("animationName" in animation && animation.animationName === "status-pulse") {
      animation.startTime = 0;
    }
  }
}

// Droppy-style geometry: a 20px icon slot after an 8px inset, so child-agent
// connectors run down the middle of their parent's slot (x = 18) and every
// nesting level shifts content by one slot.
const ROW_INSET_PX = 8;
const ICON_SLOT_PX = 20;
const CONNECTOR_CLASS_NAME =
  "pointer-events-none absolute border-dotted border-sidebar-foreground/30 [[data-project-tint]_&]:border-(--sidebar-guide)";

function connectorLeftPx(level: number): number {
  return ROW_INSET_PX + ICON_SLOT_PX / 2 + (level - 1) * ICON_SLOT_PX;
}

function threadTimeLabel(thread: SidebarThreadSummary, nowMs: number): string {
  const timestamp = thread.latestUserMessageAt ?? thread.updatedAt;
  return compactSidebarTimeLabel(formatRelativeTimeLabel(timestamp, mSource, nowMs));
}

// Settled rows read "how long ago did this wrap up", matching the Settled
// group's sort key.
function settledTimeLabel(thread: SidebarThreadSummary, nowMs: number): string {
  const timestamp = resolveSettledThreadTimestamp(thread);
  return timestamp === null
    ? ""
    : compactSidebarTimeLabel(formatRelativeTimeLabel(timestamp, mSource, nowMs));
}

// Working, or waiting on the user: a tree holding such a thread stays active.
function isSidebarThreadLive(thread: SidebarThreadSummary): boolean {
  const status = resolveSidebarThreadStatus(thread);
  return status === "working" || status === "approval" || status === "input";
}

function isSidebarThreadWorking(thread: SidebarThreadSummary): boolean {
  return resolveSidebarThreadStatus(thread) === "working";
}

function isSidebarThreadWaitingOnUser(thread: SidebarThreadSummary): boolean {
  const status = resolveSidebarThreadStatus(thread);
  return status === "approval" || status === "input";
}

const EMPTY_THREAD_KEYS: ReadonlySet<string> = new Set();

// Folded groups persist beside the folders' own state; ids a project key can never equal.
const PINNED_GROUP_ID = "viewcode-group:pinned";
const inboxGroupId = (group: InboxGroup) => `viewcode-group:inbox:${group}`;

function threadKeyOf(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

function physicalProjectKeyOf(thread: Pick<EnvironmentThreadShell, "environmentId" | "projectId">) {
  return `${thread.environmentId}:${thread.projectId}` as const;
}

const AGENT_STATUS_MARK: Record<AgentStatusGroup, SidebarStatusMarkKind> = {
  working: "working",
  "needs-you": "question",
  failed: "failed",
  done: "done",
};

function agentSummaryLabel(counts: AgentGroupCounts): string {
  const parts = [
    counts["needs-you"] > 0 ? `${counts["needs-you"]} need you` : null,
    counts.working > 0 ? `${counts.working} working` : null,
    counts.failed > 0 ? `${counts.failed} failed` : null,
    counts.done > 0 ? `${counts.done} done` : null,
  ];
  return parts.filter((part) => part !== null).join(", ");
}

/**
 * The row's status column: what the chat itself wants or is doing, then what is new, else null
 * for its time. Its folded agents speak beside their count (`FoldedAgentsMark`).
 */
function resolveRowStatusMark(input: {
  status: SidebarThreadStatus;
  isUnread: boolean;
}): { readonly kind: SidebarStatusMarkKind; readonly label: string } | null {
  const { status } = input;
  if (status === "approval") return { kind: "approval", label: "Needs approval" };
  if (status === "input") return { kind: "question", label: "Needs input" };
  if (status === "working") return { kind: "working", label: "Working" };
  if (status === "failed") return { kind: "failed", label: "Failed" };
  return input.isUnread ? { kind: "done", label: "Finished, not opened yet" } : null;
}

/**
 * The one thing a folded chat's agents most want said, with its count: any that wait on the
 * user, else any still working. Folding never hides a wait; the rest is in the row's hover card.
 */
function FoldedAgentsMark(props: { needYou: number; working: number; still: boolean }) {
  const urgent =
    props.needYou > 0
      ? ({ group: "needs-you", count: props.needYou, tone: "text-warning-foreground" } as const)
      : props.working > 0
        ? ({ group: "working", count: props.working, tone: "text-info" } as const)
        : null;
  if (urgent === null) return null;
  return (
    // The disclosure button beside it already says the counts. No `tabular-nums`: the theme
    // quiets those as metadata, and a wait must stay at full strength.
    <span
      aria-hidden
      data-folded-agents={urgent.group}
      className={cn(
        "-mr-1 inline-flex shrink-0 items-center gap-0.5 font-medium text-2xs",
        urgent.tone,
      )}
    >
      <SidebarStatusMark
        kind={AGENT_STATUS_MARK[urgent.group]}
        label=""
        size="xs"
        still={props.still}
      />
      {urgent.count}
    </span>
  );
}

function projectExpansionPreferenceKeys(project: SidebarProjectSnapshot): string[] {
  return [
    project.projectKey,
    ...project.memberProjects.map((member) => member.physicalProjectKey),
    ...project.memberProjects.map((member) => legacyProjectCwdPreferenceKey(member.workspaceRoot)),
  ];
}

// Floats at the row's right edge while the jump modifier is held, so it never
// shifts the row's own content.
function JumpHintBadge(props: { label: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-1.5 top-1/2 z-10 inline-flex h-5 -translate-y-1/2 items-center rounded-full border border-border/80 bg-background/95 px-1.5 font-mono text-3xs font-medium tracking-tight text-foreground shadow-sm"
    >
      {props.label}
    </span>
  );
}

const EMPTY_PROVIDER_ENTRIES: ReadonlyMap<string, ProviderInstanceEntry> = new Map();

function terminalProcessLabel(count: number): string {
  return `${count} terminal ${count === 1 ? "process" : "processes"} running`;
}

function SidebarThreadTooltip({
  thread,
  nowMs,
  project,
  projectDisplayName,
  environmentLabel,
  environmentMachine,
  agentSummary,
  providerEntry,
  showInstanceBadge,
  modelInstanceId,
  modelLabel,
  branchMismatch,
  terminalStatus,
  terminalProcessCount,
}: {
  /** Its child agents by state ("1 need you, 2 working"), or null without any. */
  agentSummary: string | null;
  thread: SidebarThreadSummary;
  nowMs: number;
  project: ProjectFaviconProject | null;
  projectDisplayName: string | null;
  environmentLabel: string | null;
  environmentMachine: EnvironmentMachineKind;
  providerEntry: ProviderInstanceEntry | null;
  showInstanceBadge: boolean;
  modelInstanceId: string;
  modelLabel: string;
  branchMismatch: {
    threadBranch: string;
    currentBranch: string;
  } | null;
  terminalStatus: TerminalStatusIndicator | null;
  terminalProcessCount: number;
}) {
  const driverKind = providerEntry?.driverKind ?? null;
  const supportsMultiplePullRequests = useSupportsMultiplePullRequests(thread.environmentId);
  return (
    <TooltipPopup side="right" align="start" sideOffset={4} variant="glass">
      {/* The viewport's own inset (py-1 px-2) plus this one make the floating inset. */}
      <div className="flex min-w-0 max-w-80 flex-col gap-2 px-1 py-2">
        <div className="min-w-0 truncate text-xs leading-tight font-medium text-foreground">
          {thread.title}
        </div>
        <div className="grid gap-1.5 pl-0.5 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2 text-foreground/75">
            <span className="min-w-0 truncate">
              {threadStatusLabel(resolveSidebarThreadStatus(thread))}
              {" · "}
              {formatRelativeTimeLabel(
                thread.latestUserMessageAt ?? thread.updatedAt,
                mSource,
                nowMs,
              )}
            </span>
          </div>
          {projectDisplayName ? (
            <div className="flex min-w-0 items-center gap-2">
              {project ? <ProjectFavicon project={project} className="size-3 shrink-0" /> : null}
              <div className="min-w-0 truncate text-foreground/75">{projectDisplayName}</div>
            </div>
          ) : null}
          {environmentLabel ? (
            <div className="flex min-w-0 items-center gap-2">
              <EnvironmentMachineIcon
                kind={environmentMachine}
                className="size-3 shrink-0 stroke-muted-foreground"
              />
              <div className="min-w-0 truncate text-foreground/75">{environmentLabel}</div>
            </div>
          ) : null}
          {agentSummary ? (
            <div className="flex min-w-0 items-center gap-2">
              <CornerDownRightIcon
                aria-hidden
                className="size-3 shrink-0 stroke-muted-foreground"
              />
              <div className="min-w-0 truncate text-foreground/75">{agentSummary}</div>
            </div>
          ) : null}
          {thread.branch ? (
            <div className="flex min-w-0 items-center gap-2 text-foreground/75">
              <GitBranchIcon className="size-3 shrink-0 stroke-muted-foreground" />
              <MiddleTruncate value={thread.branch} className="flex" />
            </div>
          ) : null}
          {branchMismatch ? (
            <div className="flex min-w-0 items-start gap-2 text-warning">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0 stroke-current" />
              <div className="min-w-0 flex-1 wrap-break-word leading-5">
                You're currently checked out on another branch.
              </div>
            </div>
          ) : null}
          {driverKind ? (
            <div className="flex min-w-0 items-center gap-2">
              <ProviderInstanceIcon
                driverKind={driverKind}
                displayName={
                  providerEntry?.displayName ?? thread.session?.providerName ?? modelInstanceId
                }
                accentColor={providerEntry?.accentColor}
                // Initials would swallow a size-3 glyph: accent dot, name in label.
                showBadge={showInstanceBadge && providerEntry?.accentColor !== undefined}
                badgeContent="none"
                badgeClassName="h-2 min-w-2 px-0"
                iconClassName="size-3 shrink-0 grayscale opacity-60"
              />
              <div className="min-w-0 truncate text-foreground/75">
                {showInstanceBadge && providerEntry
                  ? `${modelLabel} · ${providerEntry.displayName}`
                  : modelLabel}
              </div>
            </div>
          ) : null}
          {terminalStatus ? (
            <div className="flex min-w-0 items-center gap-2">
              <TerminalIcon
                aria-hidden
                className={cn("size-3 shrink-0", terminalStatus.colorClass)}
              />
              <div className="min-w-0 truncate text-foreground/75">
                {terminalProcessLabel(terminalProcessCount)}
              </div>
            </div>
          ) : null}
          {thread.session?.lastError ? (
            <div className="flex min-w-0 items-center gap-2 text-destructive-foreground">
              <CircleAlertIcon className="size-3 shrink-0 stroke-current" />
              <div className="min-w-0 truncate">Error occurred</div>
            </div>
          ) : null}
        </div>
        {supportsMultiplePullRequests && thread.pullRequests.length > 0 ? (
          <div className="border-t border-border/60 pt-2 pl-0.5 text-xs text-muted-foreground">
            <ThreadPullRequestsMiniList
              environmentId={thread.environmentId}
              projectId={thread.projectId}
              pullRequests={thread.pullRequests}
            />
          </div>
        ) : null}
      </div>
    </TooltipPopup>
  );
}

// Subset of useSortable applied to a pinned node. Listeners go on the node's
// top-level row (no dedicated handle): the pointer sensor's distance
// constraint keeps plain clicks working.
type SortableNodeBag = Pick<
  ReturnType<typeof useSortable>,
  "listeners" | "setNodeRef" | "transform" | "transition" | "isDragging"
>;

function SortablePinnedNode(props: {
  id: string;
  disabled: boolean;
  children: (bag: SortableNodeBag) => ReactNode;
}) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.id,
    disabled: { draggable: props.disabled },
  });
  // dnd-kit memoizes each field but not the bag, so memoized rows would
  // rerender on every shell update without this.
  const bag = (() => ({ listeners, setNodeRef, transform, transition, isDragging }))();
  return props.children(bag);
}

// Unsent work shares one look: the new-thread draft rows and thread rows
// with unsent composer text both use this tint and pen so they read alike.
const draftSurfaceClassName = "bg-warning/4 hover:bg-warning/8";
const draftPenClassName = "size-3 shrink-0 text-warning-foreground";

const rowSurfaceBaseClassName =
  "group/sidebar-row relative flex w-full cursor-pointer items-center gap-1.5 rounded-md pr-2 text-left text-row outline-none select-none focus-visible:bg-sidebar-foreground/6 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** Whether either dictation is recording into this row's draft (a thread key or a draft id). */
function useRowDictating(ownerKey: string): boolean {
  const voiceDictating = useVoiceOwnerDictating(ownerKey);
  const localDictating = useDictationStore(
    (store) =>
      store.ownerKey === ownerKey && store.state.phase !== "idle" && store.state.phase !== "error",
  );
  return voiceDictating || localDictating;
}

// One unsent draft session the user has invested content in: the typed
// prompt and its project. Clicking is a plain navigation to /draft/$draftId.
// The active draft lives inside its project folder; this list keeps
// interrupted drafts one click away.
const SidebarDraftRow = memo(function SidebarDraftRow(props: {
  draftId: DraftId;
  session: DraftSessionState;
  composer: ComposerThreadDraftState;
  projectDisplayName: string | null;
  isActive: boolean;
  onNavigate: (draftId: DraftId) => void;
  onDiscard: (draftId: DraftId) => void;
}) {
  const { composer, draftId, onDiscard, onNavigate } = props;
  const gt = useGT();
  const isDictating = useRowDictating(draftId);
  const promptPreview =
    replaceComposerContextReferences(composer.prompt, (occurrence) => occurrence.label)
      .trim()
      .split("\n", 1)[0] ?? "";
  // images mirrors persistedAttachments once rehydration finishes; before
  // that only the persisted list is populated, hence max not sum.
  const attachmentCount =
    Math.max(composer.images.length, composer.persistedAttachments.length) +
    composer.files.length +
    composer.terminalContexts.length +
    composer.previewAnnotations.length +
    composer.reviewComments.length;
  const preview =
    promptPreview.length > 0
      ? promptPreview
      : `${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"}`;
  const accessibility = resolveSidebarRowAccessibility({
    title: preview,
    statusLabel: "Unsent draft",
    projectDisplayName: props.projectDisplayName,
    isActive: props.isActive,
  });
  const handleActivate = () => onNavigate(draftId);
  const handleKeyDown = (event: ReactKeyboardEvent) => {
    // Keys targeting the nested discard button belong to the button.
    if ((event.target as HTMLElement).closest("button")) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onNavigate(draftId);
    }
  };
  const handleDiscard = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onDiscard(draftId);
  };
  return (
    <li className="list-none">
      <div
        role="button"
        tabIndex={0}
        aria-label={accessibility.label}
        aria-current={accessibility.current}
        data-testid="sidebar-draft-row"
        className={cn(
          rowSurfaceBaseClassName,
          "h-7 pl-2 text-sidebar-foreground",
          props.isActive ? "bg-sidebar-foreground/12 font-medium" : draftSurfaceClassName,
        )}
        onClick={handleActivate}
        onKeyDown={handleKeyDown}
      >
        <span className="flex size-5 shrink-0 items-center justify-center">
          <SquarePenIcon aria-hidden className={draftPenClassName} />
        </span>
        <span className="min-w-0 flex-1 truncate">{preview}</span>
        {isDictating ? (
          <MicIcon
            role="img"
            aria-label={gt`Recording`}
            data-testid="sidebar-draft-dictation-indicator"
            className="size-3 shrink-0 text-destructive"
          />
        ) : null}
        {props.projectDisplayName ? (
          <span className="max-w-[40%] shrink-0 truncate text-xs text-sidebar-muted-foreground group-hover/sidebar-row:hidden">
            {props.projectDisplayName}
          </span>
        ) : null}
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label="Discard draft"
                onClick={handleDiscard}
                className="hidden size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:inline-flex group-hover/sidebar-row:inline-flex"
              >
                <XIcon className="size-3" />
              </button>
            }
          />
          <TooltipPopup side="top">Discard draft</TooltipPopup>
        </Tooltip>
      </div>
    </li>
  );
});

interface SidebarDraftRowData {
  draftId: DraftId;
  session: DraftSessionState;
  composer: ComposerThreadDraftState;
}

// Draft sessions with user content, surfaced above the thread tree so an
// interrupted "new thread" stays one click away. Self-contained (own store
// subscription + closing divider) so per-keystroke composer updates
// re-render only this block, never the whole sidebar. Vanishes at count 0.
const SidebarDraftBlock = memo(function SidebarDraftBlock(props: {
  projectDisplayNameByKey: ReadonlyMap<string, string>;
  scopedProjectKeys: ReadonlySet<string> | null;
  routeDraftId: string | null;
  onNavigateToDraft: (draftId: DraftId) => void;
}) {
  const draftThreadsByThreadKey = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const draftsByThreadKey = useComposerDraftStore((store) => store.draftsByThreadKey);
  const clearDraftThread = useComposerDraftStore((store) => store.clearDraftThread);
  const drafts = (() => {
    const rows: SidebarDraftRowData[] = [];
    // Every non-promoted session with content gets a row, mapped or not:
    // new-thread surfaces mint fresh drafts and leave invested ones behind
    // unmapped, so the mapping only knows about the latest per project.
    for (const [draftKey, session] of Object.entries(draftThreadsByThreadKey)) {
      if (session.promotedTo != null) {
        continue;
      }
      if (
        props.scopedProjectKeys !== null &&
        !props.scopedProjectKeys.has(`${session.environmentId}:${session.projectId}`)
      ) {
        continue;
      }
      // The open draft has a provider row inside its project folder, even
      // before it has content. Never duplicate it in the invested-draft list.
      if (draftKey === props.routeDraftId) {
        continue;
      }
      const composer = draftsByThreadKey[draftKey];
      if (!composer || !composerDraftHasUserContent(composer)) {
        continue;
      }
      rows.push({ draftId: DraftId.make(draftKey), session, composer });
    }
    rows.sort((left, right) => right.session.createdAt.localeCompare(left.session.createdAt));
    return rows;
  })();
  const handleDiscard = (draftId: DraftId) => {
    // The /draft/$draftId route redirects home on its own when the draft
    // it renders disappears, so discarding the open draft needs no
    // special-casing here.
    releaseComposerDraftUploads(draftId);
    clearDraftThread(draftId);
  };
  if (drafts.length === 0) {
    return null;
  }
  return (
    <>
      {drafts.map(({ composer, draftId, session }) => (
        <SidebarDraftRow
          key={draftId}
          draftId={draftId}
          session={session}
          composer={composer}
          projectDisplayName={
            props.projectDisplayNameByKey.get(`${session.environmentId}:${session.projectId}`) ??
            null
          }
          isActive={draftId === props.routeDraftId}
          onNavigate={props.onNavigateToDraft}
          onDiscard={handleDiscard}
        />
      ))}
      <li
        aria-hidden
        data-testid="sidebar-draft-divider"
        className="mx-2 my-1 h-px list-none bg-sidebar-border/60"
      />
    </>
  );
});

/**
 * A hover action at a row's trailing edge. Stops pointer-down so pressing it
 * never starts a pinned-row drag, and double-click so it never starts a rename.
 */
function SidebarRowAction(props: {
  label: string;
  tooltip?: string;
  disabled?: boolean;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={props.label}
            disabled={props.disabled}
            onClick={props.onClick}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-sidebar-muted-foreground hover:bg-sidebar-foreground/8 hover:text-sidebar-foreground disabled:cursor-default disabled:opacity-40"
          />
        }
      >
        {props.children}
      </TooltipTrigger>
      <TooltipPopup side="top">{props.tooltip ?? props.label}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * Dotted connectors for a child-agent row. `guides` carries one "1"/"0" per
 * ancestor level above the row's parent ("1": that level's line continues past
 * this row); the row's own level ends at its middle when it is the last child.
 */
function ChildAgentConnectors(props: { depth: number; isLastSibling: boolean; guides: string }) {
  const lines: ReactNode[] = [];
  for (let index = 0; index < props.guides.length; index += 1) {
    if (props.guides[index] !== "1") continue;
    lines.push(
      <span
        key={index}
        aria-hidden
        className={cn(CONNECTOR_CLASS_NAME, "inset-y-0 border-l")}
        style={{ left: connectorLeftPx(index + 1) }}
      />,
    );
  }
  const left = connectorLeftPx(props.depth);
  return (
    <>
      {lines}
      <span
        aria-hidden
        className={cn(
          CONNECTOR_CLASS_NAME,
          "top-0 border-l",
          props.isLastSibling ? "h-1/2" : "bottom-0",
        )}
        style={{ left }}
      />
      <span
        aria-hidden
        className={cn(CONNECTOR_CLASS_NAME, "top-1/2 w-1.5 border-t")}
        style={{ left }}
      />
    </>
  );
}

const SidebarThreadRow = memo(function SidebarThreadRow(props: {
  thread: SidebarThreadSummary;
  /** 0 for a top-level thread, 1+ for child agents. */
  depth: number;
  isLastSibling: boolean;
  guides: string;
  /** Child agents below this thread (all depths); 0 hides the disclosure. */
  descendantCount: number;
  /** Child agents below this thread that are still working. */
  workingDescendantCount: number;
  /** Its lead's record of this agent: a provider-native subagent's own thread never runs. */
  agentRecord: ChildAgentRecord | undefined;
  /** Agents below this thread by status group, for the folded summary. */
  agentsWorking: number;
  agentsNeedYou: number;
  agentsFailed: number;
  agentsDone: number;
  childrenExpanded: boolean;
  onToggleChildren: (threadKey: string) => void;
  isPinned: boolean;
  pinningSupported: boolean;
  /** In a folder's Settled group: muted, and timed from settlement. */
  settled: boolean;
  /** Outside its folder (Inbox, Pinned): the row leads with its project's icon. */
  showProject: boolean;
  /** The project's chosen colour, for that icon's tile. */
  projectColor: ReturnType<typeof resolveProjectGroupColor>;
  isActive: boolean;
  openPullRequestsInRightPanel: boolean;
  jumpLabel: string | null;
  currentEnvironmentId: string | null;
  /** False while every chat in view runs on one computer, so none needs telling apart. */
  showMachine: boolean;
  environmentLabel: string | null;
  environmentMachine: EnvironmentMachineKind;
  project: EnvironmentProject | null;
  projectDisplayName: string | null;
  providerEntryByInstanceId: ReadonlyMap<string, ProviderInstanceEntry>;
  /** Re-renders the relative time label once a minute. */
  nowMinute: string;
  onThreadClick: (event: ReactMouseEvent, threadRef: ScopedThreadRef) => void;
  onThreadActivate: (threadRef: ScopedThreadRef) => void;
  onStartRename: (threadRef: ScopedThreadRef, title: string) => void;
  onRenameTitleChange: (title: string) => void;
  onCommitRename: (threadRef: ScopedThreadRef, title: string, originalTitle: string) => void;
  onCancelRename: () => void;
  isRenaming: boolean;
  renamingTitle: string;
  onContextMenu: (threadRef: ScopedThreadRef, position: { x: number; y: number }) => void;
  onPin: (threadRef: ScopedThreadRef) => void;
  onUnpin: (threadRef: ScopedThreadRef) => void;
  onArchive: (threadRef: ScopedThreadRef) => void;
  /**
   * External files dropped onto this row. The row highlights while the drag
   * is over it; the callback opens the thread and hands the files to its
   * composer.
   */
  onFileDropThreads: (threadRef: ScopedThreadRef, files: File[]) => void;
  /** Drag listeners for a reorderable pinned row. */
  dragListeners?: SortableNodeBag["listeners"] | undefined;
  isDragging?: boolean | undefined;
}) {
  const gt = useGT();
  const {
    isRenaming,
    onArchive,
    onCancelRename,
    onCommitRename,
    onContextMenu,
    onFileDropThreads,
    onPin,
    onRenameTitleChange,
    onStartRename,
    onThreadActivate,
    onThreadClick,
    onToggleChildren,
    onUnpin,
    openPullRequestsInRightPanel,
    renamingTitle,
    thread,
  } = props;
  const nowMs = Date.parse(`${props.nowMinute}:00.000Z`);
  const threadRef = (() => scopeThreadRef(thread.environmentId, thread.id))();
  const threadKey = scopedThreadKey(threadRef);
  const isChild = props.depth > 0;
  const { leaseLiveStatus, rowRef } = useSidebarRowSubscriptionLease(props.isActive);
  const isRegeneratingTitle = thread.titleRegeneration != null;
  const lastVisitedAt = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const isSelected = useThreadSelectionStore((state) => state.selectedThreadKeys.has(threadKey));
  const openPrLink = useOpenPrLink();
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: thread.environmentId,
    threadId: thread.id,
  });
  const terminalStatus = terminalStatusFromRunningIds(runningTerminalIds);
  const terminalProcessCount = runningTerminalIds.length;
  // Unsent composer text on this thread. The open thread shows its own
  // composer, so the marker only decorates rows you have navigated away from.
  const hasUnsentDraft = useThreadHasUnsentDraft(threadRef) && !props.isActive;
  // Adapted from J3 Code (MIT): the chat a dictation is recording into wears a mic, so a
  // recording left behind on another chat can be found. Either dictation counts.
  const isDictating = useRowDictating(threadKey);
  const clearComposerContent = useComposerDraftStore((store) => store.clearComposerContent);
  const handleDiscardDraftClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    releaseComposerDraftUploads(threadRef);
    clearComposerContent(threadRef);
  };

  const gitCwd = thread.worktreePath ?? props.project?.workspaceRoot ?? null;
  const linkedPullRequestStatus = useLinkedThreadPullRequest(
    thread.environmentId,
    thread.linkedPullRequest,
    leaseLiveStatus,
    thread.pullRequests,
    thread.branchPullRequest,
  );
  const gitStatus = useEnvironmentQuery(
    leaseLiveStatus && (thread.branch != null || thread.worktreePath !== null) && gitCwd !== null
      ? vcsEnvironment.status({
          environmentId: thread.environmentId,
          input: { cwd: gitCwd },
        })
      : null,
  );
  const visibleGitStatus = useRetainedValue(
    JSON.stringify([thread.environmentId, gitCwd]),
    gitStatus.data,
  );
  const pr = linkedPullRequestStatus?.pr ?? null;
  const supportsMultiplePullRequests = useSupportsMultiplePullRequests(thread.environmentId);
  const currentLinkedPr = supportsMultiplePullRequests
    ? resolveThreadCurrentPullRequestLink(thread.pullRequests)
    : null;

  // Never-visited counts as read, so switching sidebars does not light up
  // every historical thread as unread.
  const isUnread = hasUnseenCompletion({ ...thread, lastVisitedAt });
  const status = resolveSidebarThreadStatus(thread);
  const isRunning = thread.session?.status === "running" && thread.session.activeTurnId != null;
  // Child agents read by their group in the chat: a static dot and the time that matters.
  const agentGroup = isChild ? resolveAgentStatusGroup(thread, props.agentRecord) : null;
  const agentCounts = (
    (() => ({
      working: props.agentsWorking,
      "needs-you": props.agentsNeedYou,
      failed: props.agentsFailed,
      done: props.agentsDone,
    })) satisfies () => AgentGroupCounts
  )();
  const statusMark =
    agentGroup !== null
      ? {
          kind: AGENT_STATUS_MARK[agentGroup],
          label: `${AGENT_STATUS_GROUP_LABEL[agentGroup]}, ${agentTimeLabel(thread, agentGroup, nowMs)}`,
        }
      : resolveRowStatusMark({ status, isUnread });

  const branchMismatch = resolveLocalCheckoutBranchMismatch({
    effectiveEnvMode: thread.worktreePath === null ? "local" : "worktree",
    activeWorktreePath: thread.worktreePath,
    activeThreadBranch: thread.branch,
    currentGitBranch: visibleGitStatus?.refName ?? null,
  });
  const prStatus = prStatusIndicator(pr, linkedPullRequestStatus?.sourceControlProvider);

  const modelInstanceId = thread.session?.providerInstanceId ?? thread.modelSelection.instanceId;
  const providerEntry = props.providerEntryByInstanceId.get(modelInstanceId) ?? null;
  const driverKind = providerEntry?.driverKind ?? null;
  const showInstanceBadge =
    providerEntry !== null &&
    shouldShowInstanceBadge(providerEntry, props.providerEntryByInstanceId.values());
  const selectedModel = providerEntry?.models.find(
    (model) => model.slug === thread.modelSelection.model,
  );
  const modelLabel = selectedModel
    ? getTriggerDisplayModelName(selectedModel, providerEntry?.driverKind)
    : thread.modelSelection.model;

  // The local environment is "this machine" and needs no marker; every other one gets its
  // machine glyph, unless every chat in view runs on the same one.
  const isRemote = props.showMachine && thread.environmentId !== props.currentEnvironmentId;
  const machineLabel = `Runs on ${props.environmentLabel ?? "another computer"}`;

  const handleClick = (event: ReactMouseEvent) => {
    onThreadClick(event, threadRef);
  };
  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    onContextMenu(threadRef, { x: event.clientX, y: event.clientY });
  };
  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowRight" && props.descendantCount > 0 && !props.childrenExpanded) {
      event.preventDefault();
      onToggleChildren(threadKey);
      return;
    }
    if (event.key === "ArrowLeft" && props.descendantCount > 0 && props.childrenExpanded) {
      event.preventDefault();
      onToggleChildren(threadKey);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onThreadActivate(threadRef);
  };
  const handleDoubleClick = (event: ReactMouseEvent) => {
    if (isRenaming || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if ((event.target as HTMLElement).closest("button, a, input")) return;
    event.preventDefault();
    onStartRename(threadRef, thread.title);
  };
  const handleToggleChildrenClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onToggleChildren(threadKey);
  };
  const handlePinClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    (props.isPinned ? onUnpin : onPin)(threadRef);
  };
  const handleArchiveClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onArchive(threadRef);
  };
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const fileDropHandlers = (() =>
    makeWorkspaceFileDropHandlers({
      setDragActive: setIsFileDragOver,
      addFiles: (files) => {
        onFileDropThreads(threadRef, files);
      },
      addFolders: () => {},
    }))();
  // A drop lands on a child or outside the window entirely, so dragend is
  // the reset of last resort for the row's highlight.
  useEffect(() => {
    if (!isFileDragOver) return;
    const clearFileDrag = () => setIsFileDragOver(false);
    window.addEventListener("dragend", clearFileDrag);
    return () => window.removeEventListener("dragend", clearFileDrag);
  }, [isFileDragOver]);
  const renameCommittedRef = useRef(false);
  useEffect(() => {
    if (isRenaming) renameCommittedRef.current = false;
  }, [isRenaming]);
  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      renameCommittedRef.current = true;
      onCommitRename(threadRef, renamingTitle, thread.title);
    } else if (event.key === "Escape") {
      event.preventDefault();
      renameCommittedRef.current = true;
      onCancelRename();
    }
  };
  const handleRenameBlur = () => {
    if (!renameCommittedRef.current) {
      onCommitRename(threadRef, renamingTitle, thread.title);
    }
  };
  const handlePrClick = (event: ReactMouseEvent<HTMLElement>) => {
    const url = pr?.url ?? currentLinkedPr?.url;
    if (!url) return;
    const openedInRightPanel = openPrLink(
      event,
      url,
      openPullRequestsInRightPanel ? threadRef : undefined,
    );
    if (openedInRightPanel && openPullRequestsInRightPanel && !props.isActive) {
      onThreadActivate(threadRef);
    }
  };
  const prBadgeShape = supportsMultiplePullRequests
    ? resolveThreadPullRequestBadge(thread.pullRequests)
    : null;
  const handlePrListClick = () => {
    useRightPanelStore.getState().open(threadRef, "pull-requests");
    if (!props.isActive) onThreadActivate(threadRef);
  };

  const prBadge =
    !isChild && (prBadgeShape?.kind === "stack" || pr || currentLinkedPr) ? (
      <ThreadPullRequestBadgeControl
        render={<InlineButton />}
        badge={prBadgeShape}
        environmentId={thread.environmentId}
        projectId={thread.projectId}
        pullRequests={thread.pullRequests}
        number={pr?.number ?? currentLinkedPr?.number}
        url={pr?.url ?? currentLinkedPr?.url}
        status={prStatus}
        onOpenList={handlePrListClick}
        onOpenPullRequest={handlePrClick}
        iconOnly
      />
    ) : null;
  const terminalStatusIcon = terminalStatus ? (
    <span
      role="img"
      aria-label={terminalProcessLabel(terminalProcessCount)}
      data-testid={`sidebar-terminal-status-${thread.id}`}
      className={cn("inline-flex shrink-0 items-center justify-center", terminalStatus.colorClass)}
    >
      <TerminalIcon
        className={cn("size-3", terminalStatus.pulse && "motion-safe:animate-status-pulse")}
        onAnimationStart={synchronizeTerminalPulse}
      />
    </span>
  ) : null;

  // Chats line up under their folder's name; outside it, the project's own icon leads.
  const { projectColor } = props;
  const leadingIcon = isChild ? null : props.showProject && props.project ? (
    <span
      data-sidebar-folder-badge=""
      data-colored={projectColor ? "" : undefined}
      className={cn(
        "flex size-5 items-center justify-center rounded-sm",
        projectColor && projectAccentClassName(projectColor),
      )}
    >
      <ProjectFavicon
        project={props.project}
        className={cn(
          "size-3.5",
          !props.project.projectIcon &&
            !props.project.faviconPath &&
            (projectColor
              ? "text-(--project-accent)"
              : projectIconColorClassName(deriveProjectIdentity(props.project.title).color)),
        )}
        bareMonogram={projectColor !== null}
        fallbackIcon={FolderIcon}
        iconFallback={!props.project.projectIcon && !props.project.faviconPath}
      />
    </span>
  ) : isRemote ? (
    <EnvironmentMachineIcon
      role="img"
      aria-label={machineLabel}
      data-sidebar-machine=""
      kind={props.environmentMachine}
      className="size-3.5 text-sidebar-muted-foreground/80"
    />
  ) : null;

  const title = isRenaming ? (
    <input
      autoFocus
      value={renamingTitle}
      aria-label="Thread title"
      onChange={(event) => onRenameTitleChange(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={handleRenameKeyDown}
      onBlur={handleRenameBlur}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      className="min-w-0 flex-1 rounded-sm border border-input bg-card px-1 text-row text-card-foreground outline-none focus:border-foreground"
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "min-w-0 flex-1 truncate",
        props.isActive || isUnread || status === "input" || status === "approval"
          ? "text-sidebar-foreground"
          : props.settled
            ? "text-sidebar-foreground/50"
            : isChild
              ? "text-sidebar-muted-foreground"
              : "text-sidebar-foreground/75",
        isUnread && !isChild && "font-semibold",
        isRegeneratingTitle && "opacity-55",
      )}
    >
      {thread.title}
    </span>
  );
  // The title leads the row's name and its linear reading; the visible title
  // sits after the status glyph, so it is hidden in favor of this copy.
  const accessibleTitle = isRenaming ? null : <span className="sr-only">{thread.title}</span>;
  const accessibility = resolveSidebarRowAccessibility({
    title: thread.title,
    statusLabel: status === "ready" ? null : threadStatusLabel(status),
    projectDisplayName: props.projectDisplayName,
    isActive: props.isActive,
  });

  const dictationIndicator = isDictating ? (
    <MicIcon
      role="img"
      aria-label={gt`Recording`}
      data-testid={`sidebar-dictation-indicator-${thread.id}`}
      className="size-3 shrink-0 text-destructive"
    />
  ) : null;
  const draftIndicator = hasUnsentDraft ? (
    <SquarePenIcon
      role="img"
      aria-label="Unsent draft"
      data-testid={`sidebar-draft-indicator-${thread.id}`}
      className={draftPenClassName}
    />
  ) : null;

  const rowStyle: CSSProperties | undefined = isChild
    ? { paddingLeft: ROW_INSET_PX + props.depth * ICON_SLOT_PX }
    : undefined;

  return (
    <Tooltip disabled={props.isDragging === true}>
      <TooltipTrigger
        render={
          <div
            ref={rowRef}
            role="button"
            tabIndex={0}
            data-thread-item
            data-testid={isChild ? "sidebar-row-child" : "sidebar-row"}
            aria-label={accessibility.label}
            aria-current={accessibility.current}
            aria-expanded={props.descendantCount > 0 ? props.childrenExpanded : undefined}
            aria-busy={isRegeneratingTitle || undefined}
            style={rowStyle}
            className={cn(
              rowSurfaceBaseClassName,
              isChild ? "h-6 text-xs" : "h-7 pl-2",
              props.isActive
                ? "bg-sidebar-foreground/12 text-sidebar-foreground"
                : isSelected
                  ? "bg-sidebar-foreground/10 text-sidebar-foreground"
                  : hasUnsentDraft
                    ? cn(draftSurfaceClassName, "text-sidebar-foreground")
                    : "text-sidebar-foreground hover:bg-sidebar-foreground/6",
              isFileDragOver && "ring-1 ring-inset ring-primary/70",
              props.isDragging && "bg-sidebar shadow-lg ring-1 ring-sidebar-border",
            )}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onContextMenu={handleContextMenu}
            {...fileDropHandlers}
            {...(props.dragListeners ?? {})}
          />
        }
      >
        {accessibleTitle}
        {isChild ? (
          <ChildAgentConnectors
            depth={props.depth}
            isLastSibling={props.isLastSibling}
            guides={props.guides}
          />
        ) : null}
        {isChild ? null : (
          <span
            className={cn(
              "relative flex size-5 shrink-0 items-center justify-center",
              props.settled && !props.isActive && "opacity-60",
            )}
          >
            {leadingIcon}
          </span>
        )}
        {title}
        {dictationIndicator}
        {draftIndicator}
        {isRegeneratingTitle ? (
          <span role="status" className="sr-only">
            Regenerating title
          </span>
        ) : null}
        {props.descendantCount > 0 && !props.childrenExpanded ? (
          <FoldedAgentsMark
            needYou={props.agentsNeedYou}
            working={props.agentsWorking}
            still={status === "working"}
          />
        ) : null}
        {props.descendantCount > 0 ? (
          <button
            type="button"
            aria-label={
              props.childrenExpanded
                ? "Collapse child agents"
                : `Expand child agents, ${agentSummaryLabel(agentCounts)}`
            }
            onClick={handleToggleChildrenClick}
            onDoubleClick={(event) => event.stopPropagation()}
            className="inline-flex h-5 shrink-0 cursor-pointer items-center gap-0.5 rounded-sm px-1 text-2xs text-sidebar-muted-foreground tabular-nums hover:bg-sidebar-foreground/8 hover:text-sidebar-foreground"
          >
            <CornerDownRightIcon
              aria-hidden
              className={cn("size-3", props.childrenExpanded && "text-sidebar-foreground")}
            />
            {props.descendantCount}
          </button>
        ) : null}
        {isRemote && props.showProject && !isChild ? (
          <EnvironmentMachineIcon
            role="img"
            aria-label={machineLabel}
            data-sidebar-machine=""
            kind={props.environmentMachine}
            className="size-3 shrink-0 text-sidebar-muted-foreground"
          />
        ) : null}
        {terminalStatusIcon}
        {prBadge}
        <SidebarThreadRowControls
          resting={
            <>
              {statusMark ? (
                <SidebarStatusMark
                  kind={statusMark.kind}
                  label={statusMark.label}
                  size={isChild ? "xs" : "sm"}
                />
              ) : thread.backgroundLiveness === "monitoring" ? (
                <EyeIcon
                  role="img"
                  aria-label="Monitoring"
                  className="size-3.5 text-sidebar-muted-foreground"
                />
              ) : (
                <span className="text-2xs text-sidebar-muted-foreground tabular-nums">
                  {props.settled ? settledTimeLabel(thread, nowMs) : threadTimeLabel(thread, nowMs)}
                </span>
              )}
            </>
          }
          actions={
            <>
              {hasUnsentDraft ? (
                <SidebarRowAction label="Discard draft" onClick={handleDiscardDraftClick}>
                  <XIcon className="size-3" />
                </SidebarRowAction>
              ) : null}
              {props.pinningSupported && !isChild ? (
                <SidebarRowAction
                  label={props.isPinned ? "Unpin thread" : "Pin thread"}
                  onClick={handlePinClick}
                >
                  {props.isPinned ? (
                    <PinOffIcon className="size-3" />
                  ) : (
                    <PinIcon className="size-3" />
                  )}
                </SidebarRowAction>
              ) : null}
              <SidebarRowAction
                label="Archive thread"
                disabled={isRunning}
                onClick={handleArchiveClick}
              >
                <ArchiveIcon className="size-3" />
              </SidebarRowAction>
            </>
          }
        />
        <span className="flex size-4 shrink-0 items-center justify-center">
          {driverKind ? (
            <ProviderInstanceIcon
              driverKind={driverKind}
              displayName={
                providerEntry?.displayName ?? thread.session?.providerName ?? modelInstanceId
              }
              accentColor={providerEntry?.accentColor}
              showBadge={showInstanceBadge && !isChild}
              iconClassName={isChild ? "size-3 opacity-70" : "size-3.5 opacity-85"}
              badgeClassName="right-[-0.1875rem] bottom-[-0.1875rem] h-2.5 min-w-2.5 px-0.5 text-5xs"
            />
          ) : null}
        </span>
        {props.jumpLabel ? <JumpHintBadge label={props.jumpLabel} /> : null}
      </TooltipTrigger>
      <SidebarThreadTooltip
        thread={thread}
        nowMs={nowMs}
        project={props.project}
        projectDisplayName={props.projectDisplayName}
        environmentLabel={isRemote ? machineLabel : props.environmentLabel}
        environmentMachine={props.environmentMachine}
        agentSummary={props.descendantCount > 0 ? agentSummaryLabel(agentCounts) : null}
        providerEntry={providerEntry}
        showInstanceBadge={showInstanceBadge}
        modelInstanceId={modelInstanceId}
        modelLabel={modelLabel}
        branchMismatch={branchMismatch}
        terminalStatus={terminalStatus}
        terminalProcessCount={terminalProcessCount}
      />
    </Tooltip>
  );
});

/** Collapsible project header: folder, name, count while collapsed, hover actions. */
const SidebarProjectFolderRow = memo(function SidebarProjectFolderRow(props: {
  group: SidebarProjectSnapshot;
  expanded: boolean;
  threadCount: number;
  showEnvironment: boolean;
  primaryEnvironmentId: SidebarProjectSnapshot["environmentId"] | null;
  machineByEnvironmentId: ReadonlyMap<
    SidebarProjectSnapshot["environmentId"],
    EnvironmentMachineKind
  >;
  /** This folder's search field is open. */
  searching: boolean;
  /** Named on the row while it is open ("Sort: Status"). */
  sortOrder: FolderSortOrder;
  /** Top-level chats waiting on the user, and working (themselves or through an agent). */
  needsYouCount: number;
  workingCount: number;
  onToggle: (group: SidebarProjectSnapshot) => void;
  onToggleSearch: (group: SidebarProjectSnapshot) => void;
  onNewThread: (group: SidebarProjectSnapshot) => void;
  onOpenMenu: (group: SidebarProjectSnapshot, position: { x: number; y: number }) => void;
  onChooseIcon: (group: SidebarProjectSnapshot) => void;
}) {
  const { group, onChooseIcon, onNewThread, onOpenMenu, onToggle, onToggleSearch } = props;
  const handleSearchClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onToggleSearch(group);
  };
  const handleChooseIconClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onChooseIcon(group);
  };
  const handleToggle = () => onToggle(group);
  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (
      event.key === "Enter" ||
      event.key === " " ||
      (event.key === "ArrowRight" && !props.expanded) ||
      (event.key === "ArrowLeft" && props.expanded)
    ) {
      event.preventDefault();
      onToggle(group);
    }
  };
  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    onOpenMenu(group, { x: event.clientX, y: event.clientY });
  };
  const handleNewThreadClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onNewThread(group);
  };
  const handleMenuClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    onOpenMenu(group, { x: rect.left, y: rect.bottom + 4 });
  };
  const FolderGlyph = props.expanded ? FolderOpenIcon : FolderIcon;
  const projectColor = resolveProjectGroupColor(group);
  const folderColorClassName = projectColor
    ? "text-(--project-accent)"
    : projectIconColorClassName(deriveProjectIdentity(group.title).color);
  // The badge shows the project's logo, saved or found; without one, its tinted folder.
  const automaticIcon = !group.projectIcon && !group.faviconPath;
  return (
    <SidebarProjectHoverCard group={group} threadCount={props.threadCount}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={props.expanded}
        data-testid="sidebar-project-row"
        data-thread-selection-safe
        className={cn(
          rowSurfaceBaseClassName,
          "h-7 pl-2 font-medium text-sidebar-foreground/70 hover:bg-sidebar-foreground/6 hover:text-sidebar-foreground",
        )}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
      >
        <button
          type="button"
          aria-label={`Change icon and color for ${group.displayName}`}
          onClick={handleChooseIconClick}
          onKeyDown={(event) => event.stopPropagation()}
          data-sidebar-folder-badge=""
          data-colored={projectColor ? "" : undefined}
          className={cn(
            "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm hover:bg-sidebar-foreground/8",
            projectColor && projectAccentClassName(projectColor),
          )}
        >
          <ProjectFavicon
            project={group}
            className={automaticIcon ? cn("size-3.5", folderColorClassName) : "size-3.5"}
            bareMonogram={!!projectColor}
            fallbackIcon={FolderGlyph}
            iconFallback={automaticIcon}
          />
        </button>
        <span className="min-w-0 flex-1 truncate">{group.displayName}</span>
        {props.showEnvironment ? (
          <ProjectEnvironmentBadge
            group={group}
            primaryEnvironmentId={props.primaryEnvironmentId}
            machineByEnvironmentId={props.machineByEnvironmentId}
          />
        ) : null}
        {props.expanded && props.sortOrder === DEFAULT_FOLDER_SORT_ORDER ? null : props.expanded ? (
          <span
            data-folder-sort-label=""
            className="shrink-0 text-2xs font-normal text-sidebar-muted-foreground group-hover/sidebar-row:hidden group-focus-visible/sidebar-row:hidden group-has-[:focus-visible]/sidebar-row:hidden"
          >
            Sort: {FOLDER_SORT_ORDER_LABEL[props.sortOrder]}
          </span>
        ) : props.threadCount > 0 ? (
          // A closed folder says what is inside and what is happening there.
          <span className="shrink-0 text-2xs font-normal text-sidebar-muted-foreground tabular-nums group-hover/sidebar-row:hidden group-focus-visible/sidebar-row:hidden group-has-[:focus-visible]/sidebar-row:hidden">
            {props.threadCount} {props.threadCount === 1 ? "chat" : "chats"}
            {props.needsYouCount > 0 ? (
              <span className="text-warning-foreground">
                {" "}
                · {props.needsYouCount} {props.needsYouCount === 1 ? "needs" : "need"} you
              </span>
            ) : null}
            {props.workingCount > 0 ? (
              <span className="text-info"> · {props.workingCount} working</span>
            ) : null}
          </span>
        ) : null}
        {/* Collapsed rather than display:none, so Tab can reach the actions: hidden ones are not
            focusable, and they hide the moment focus leaves the previous control. */}
        <span className="flex w-0 shrink-0 items-center gap-0.5 overflow-hidden opacity-0 group-hover/sidebar-row:w-auto group-hover/sidebar-row:opacity-100 group-focus-visible/sidebar-row:w-auto group-focus-visible/sidebar-row:opacity-100 group-has-[:focus-visible]/sidebar-row:w-auto group-has-[:focus-visible]/sidebar-row:opacity-100">
          <SidebarRowAction
            label={
              props.searching
                ? `Close search in ${group.displayName}`
                : `Search threads in ${group.displayName}`
            }
            tooltip={props.searching ? "Close search" : "Search this project"}
            onClick={handleSearchClick}
          >
            <SearchIcon className="size-3.5" />
          </SidebarRowAction>
          <SidebarRowAction
            label={`New thread in ${group.displayName}`}
            tooltip="New thread"
            onClick={handleNewThreadClick}
          >
            <PlusIcon className="size-3.5" />
          </SidebarRowAction>
          <SidebarRowAction
            label={`${group.displayName} actions`}
            tooltip="More actions"
            onClick={handleMenuClick}
          >
            <EllipsisIcon className="size-3.5" />
          </SidebarRowAction>
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 shrink-0 text-sidebar-muted-foreground opacity-70 transition-transform",
            !props.expanded && "-rotate-90",
          )}
        />
      </div>
    </SidebarProjectHoverCard>
  );
});

/**
 * One folder's search field, shown at the top of the folder while its search
 * is open. Escape or the close button clears the query and closes it.
 */
const SidebarFolderSearchField = memo(function SidebarFolderSearchField(props: {
  folderName: string;
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}) {
  const { onClose, onQueryChange } = props;
  return (
    <div className="flex h-7 items-center gap-1.5 pr-2 pl-2" data-thread-selection-safe>
      <span className="flex size-5 shrink-0 items-center justify-center">
        <SearchIcon aria-hidden className="size-3 text-sidebar-muted-foreground" />
      </span>
      <input
        autoFocus
        value={props.query}
        aria-label={`Search threads in ${props.folderName}`}
        placeholder="Search this project"
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className="min-w-0 flex-1 bg-transparent text-row text-sidebar-foreground outline-none placeholder:text-sidebar-muted-foreground"
      />
      <SidebarRowAction label="Close project search" onClick={onClose}>
        <XIcon className="size-3" />
      </SidebarRowAction>
    </div>
  );
});

/** "N done": a chat's finished agents, folded by default, newest first when open. */
const SidebarDoneGroupRow = memo(function SidebarDoneGroupRow(props: {
  leadKey: string;
  count: number;
  expanded: boolean;
  onToggle: (leadKey: string) => void;
}) {
  const { leadKey, onToggle } = props;
  const handleClick = () => onToggle(leadKey);
  return (
    <button
      type="button"
      aria-expanded={props.expanded}
      data-testid="sidebar-agent-done-group"
      data-thread-selection-safe
      onClick={handleClick}
      className={cn(
        rowSurfaceBaseClassName,
        "h-6 pl-7 text-2xs text-sidebar-muted-foreground hover:bg-sidebar-foreground/6 hover:text-sidebar-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          CONNECTOR_CLASS_NAME,
          "top-0 border-l",
          props.expanded ? "bottom-0" : "h-1/2",
        )}
        style={{ left: connectorLeftPx(1) }}
      />
      <ChevronRightIcon
        aria-hidden
        className={cn("size-3 shrink-0", props.expanded && "rotate-90")}
      />
      <span className="min-w-0 flex-1 truncate">
        <span className="tabular-nums">{props.count}</span> done
      </span>
    </button>
  );
});

/** The collapsible "Settled · N" row at the bottom of a project folder. */
const SidebarSettledGroupRow = memo(function SidebarSettledGroupRow(props: {
  folderKey: string;
  count: number;
  expanded: boolean;
  /** A folder search decides the open state while it filters. */
  disabled: boolean;
  onToggle: (folderKey: string) => void;
  /** Absent when nothing here can be archived, as on a read-only connection. */
  onArchiveAll?: ((folderKey: string) => void) | undefined;
  archiving: boolean;
}) {
  const gt = useGT();
  const { folderKey, onToggle, onArchiveAll } = props;
  const handleClick = () => onToggle(folderKey);
  const toggle = (
    <button
      type="button"
      aria-expanded={props.expanded}
      disabled={props.disabled}
      data-testid="sidebar-settled-group"
      data-thread-selection-safe
      onClick={handleClick}
      className={cn(
        rowSurfaceBaseClassName,
        "h-6 pl-2 text-2xs text-sidebar-muted-foreground hover:bg-sidebar-foreground/6 hover:text-sidebar-foreground disabled:cursor-default disabled:hover:bg-transparent",
      )}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        <CircleCheckIcon aria-hidden className="size-3" />
      </span>
      <span className="min-w-0 flex-1 truncate">
        Settled · <span className="tabular-nums">{props.count}</span>
      </span>
      <ChevronRightIcon
        aria-hidden
        className={cn("size-3 shrink-0", props.expanded && "rotate-90")}
      />
    </button>
  );
  if (!onArchiveAll) return toggle;
  // Adapted from J3 Code (MIT): one control archives the whole group. It sits beside the
  // toggle, not inside it, and shows on hover or focus like a row's own actions.
  return (
    <div className="group/settled relative">
      {toggle}
      <span className="absolute inset-y-0 right-6 flex items-center opacity-0 group-hover/settled:opacity-100 group-has-[:focus-visible]/settled:opacity-100 pointer-coarse:opacity-100">
        <SidebarRowAction
          label={gt`Archive all settled threads`}
          disabled={props.archiving}
          onClick={() => onArchiveAll(folderKey)}
        >
          <ArchiveIcon className="size-3" />
        </SidebarRowAction>
      </span>
    </div>
  );
});

/** Heads RockBot's chats in the sidebar while one is open; New chat stays visible. */
const SidebarRockBotHeader = memo(function SidebarRockBotHeader(props: {
  chatCount: number;
  onNewChat: () => void;
}) {
  return (
    <div className={cn(rowSurfaceBaseClassName, "h-7 cursor-default pl-2 font-medium")}>
      <BotIcon aria-hidden className="size-3.5 shrink-0 text-sidebar-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-sidebar-foreground/70">RockBot</span>
      <span className="shrink-0 text-2xs font-normal text-sidebar-muted-foreground tabular-nums">
        {props.chatCount} {props.chatCount === 1 ? "chat" : "chats"}
      </span>
      <SidebarRowAction label="New RockBot chat" tooltip="New chat" onClick={props.onNewChat}>
        <SquarePenIcon className="size-3.5" />
      </SidebarRowAction>
    </div>
  );
});

const scrollSearchResultIntoView = (node: HTMLElement | null) => {
  node?.scrollIntoView({ block: "nearest" });
};

const SidebarSearchResultRow = memo(function SidebarSearchResultRow(props: {
  thread: SidebarThreadSummary;
  nowMinute: string;
  project: EnvironmentProject | null;
  projectDisplayName: string | null;
  environmentLabel: string | null;
  environmentMachine: EnvironmentMachineKind;
  providerEntryByInstanceId: ReadonlyMap<string, ProviderInstanceEntry>;
  resultIndex: number;
  resultKeys: ReadonlyArray<string>;
  highlight: SearchHighlight;
  isRouteActive: boolean;
  searchMatch: EnvironmentThreadSearchMatch | null;
  searchQuery: string;
  onHighlight: () => void;
  onSelect: () => void;
  onFileDropThreads: (threadRef: ScopedThreadRef, files: File[]) => void;
}) {
  const { thread } = props;
  // Rows follow the highlight themselves, so moving it does not render the sidebar.
  const isHighlighted = useStore(
    props.highlight,
    ({ key }) => activeSearchResultIndex(props.resultKeys, key, false) === props.resultIndex,
  );
  const isKeyboardHighlighted = useStore(
    props.highlight,
    ({ key, scrollIntoView }) =>
      scrollIntoView && activeSearchResultIndex(props.resultKeys, key, false) === props.resultIndex,
  );
  const nowMs = Date.parse(`${props.nowMinute}:00.000Z`);
  const accessibility = resolveSidebarRowAccessibility({
    title: thread.title,
    statusLabel: null,
    projectDisplayName: props.projectDisplayName,
    isActive: props.isRouteActive,
  });
  const threadRef = (() => scopeThreadRef(thread.environmentId, thread.id))();
  const { leaseLiveStatus, rowRef } = useSidebarRowSubscriptionLease(
    isHighlighted || props.isRouteActive,
  );
  // Same details tooltip as the regular rows: a search hit is still a thread,
  // and the hover card is how you disambiguate identically-titled results.
  const gitCwd = thread.worktreePath ?? props.project?.workspaceRoot ?? null;
  const gitStatus = useEnvironmentQuery(
    leaseLiveStatus && (thread.branch != null || thread.worktreePath !== null) && gitCwd !== null
      ? vcsEnvironment.status({
          environmentId: thread.environmentId,
          input: { cwd: gitCwd },
        })
      : null,
  );
  const visibleGitStatus = useRetainedValue(
    JSON.stringify([thread.environmentId, gitCwd]),
    gitStatus.data,
  );
  const branchMismatch = resolveLocalCheckoutBranchMismatch({
    effectiveEnvMode: thread.worktreePath === null ? "local" : "worktree",
    activeWorktreePath: thread.worktreePath,
    activeThreadBranch: thread.branch,
    currentGitBranch: visibleGitStatus?.refName ?? null,
  });
  const modelInstanceId = thread.session?.providerInstanceId ?? thread.modelSelection.instanceId;
  const providerEntry = props.providerEntryByInstanceId.get(modelInstanceId) ?? null;
  const showInstanceBadge =
    providerEntry !== null &&
    shouldShowInstanceBadge(providerEntry, props.providerEntryByInstanceId.values());
  const selectedModel = providerEntry?.models.find(
    (model) => model.slug === thread.modelSelection.model,
  );
  const modelLabel = selectedModel
    ? getTriggerDisplayModelName(selectedModel, providerEntry?.driverKind)
    : thread.modelSelection.model;
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: thread.environmentId,
    threadId: thread.id,
  });
  const terminalStatus = terminalStatusFromRunningIds(runningTerminalIds);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const fileDropHandlers = (() =>
    makeWorkspaceFileDropHandlers({
      setDragActive: setIsFileDragOver,
      addFiles: (files) => {
        props.onFileDropThreads(threadRef, files);
      },
      addFolders: () => {},
    }))();
  useEffect(() => {
    if (!isFileDragOver) return;
    const clearFileDrag = () => setIsFileDragOver(false);
    window.addEventListener("dragend", clearFileDrag);
    return () => window.removeEventListener("dragend", clearFileDrag);
  }, [isFileDragOver]);
  return (
    <li
      role="presentation"
      className="list-none"
      ref={isKeyboardHighlighted ? scrollSearchResultIntoView : undefined}
      {...fileDropHandlers}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              ref={rowRef}
              id={searchResultElementId(props.resultIndex)}
              type="button"
              role="option"
              // aria-activedescendant options: focus stays on the search input,
              // which owns all keyboard interaction for the listbox.
              tabIndex={-1}
              aria-selected={isHighlighted}
              aria-current={accessibility.current}
              aria-label={accessibility.label}
              onMouseMove={props.onHighlight}
              onClick={props.onSelect}
              className={cn(
                "flex min-h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-row outline-none",
                isHighlighted || props.isRouteActive
                  ? "bg-sidebar-foreground/12 text-sidebar-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-foreground/6 hover:text-sidebar-foreground",
                isFileDragOver && "ring-1 ring-inset ring-primary/70",
              )}
            />
          }
        >
          <span className="flex size-5 shrink-0 items-center justify-center self-start">
            {props.project ? (
              <ProjectFavicon project={props.project} className="size-3.5" />
            ) : (
              <MessageSquareIcon aria-hidden className="size-3.5 text-sidebar-muted-foreground" />
            )}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{thread.title}</span>
              <span className="shrink-0 text-2xs text-sidebar-muted-foreground tabular-nums">
                {threadTimeLabel(thread, nowMs)}
              </span>
            </span>
            {props.searchMatch ? (
              <ThreadSearchMatchExcerpt
                match={{
                  source: props.searchMatch.source,
                  snippet: props.searchMatch.snippet,
                  query: props.searchQuery,
                }}
              />
            ) : null}
          </span>
        </TooltipTrigger>
        <SidebarThreadTooltip
          thread={thread}
          nowMs={nowMs}
          project={props.project}
          projectDisplayName={props.projectDisplayName}
          environmentLabel={props.environmentLabel}
          environmentMachine={props.environmentMachine}
          agentSummary={null}
          providerEntry={providerEntry}
          showInstanceBadge={showInstanceBadge}
          modelInstanceId={modelInstanceId}
          modelLabel={modelLabel}
          branchMismatch={branchMismatch}
          terminalStatus={terminalStatus}
          terminalProcessCount={runningTerminalIds.length}
        />
      </Tooltip>
    </li>
  );
});

const ProjectIconPickerDialog = lazy(() =>
  import("./settings/ProjectIconPickerDialog").then((module) => ({
    default: module.ProjectIconPickerDialog,
  })),
);

type ProjectMenuAction =
  | "sort"
  | `sort:${FolderSortOrder}`
  | "new-thread"
  | "copy-path"
  | "import-sessions"
  | "remove-imported-sessions"
  | "project-icon"
  | "project-color"
  | "project-settings";

export default function Sidebar() {
  const gt = useGT();
  const projects = useProjects();
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const isSearchingThreads = threadSearchQuery.trim().length > 0;
  // As upstream's sidebar: held through a running thread's ticks, live while searching, which
  // ranks by recorded opens. A whole-sidebar render per streamed item was the cost.
  const threads = useSidebarViewCodeThreadShells(isSearchingThreads);
  // Agents their lead runs inside its own provider session read as working from the lead's shell.
  const agentRecordOf = childAgentRecordsFromShells(threads);
  const agentGroupOf = (thread: EnvironmentThreadShell) =>
    resolveAgentStatusGroup(thread, agentRecordOf(thread));
  const isThreadWorking = (thread: EnvironmentThreadShell) =>
    isSidebarThreadWorking(thread) || agentRecordOf(thread) !== undefined;
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const confirmThreadDelete = useClientSettings((s) => s.confirmThreadDelete);
  const confirmThreadArchive = useClientSettings((s) => s.confirmThreadArchive);
  const sidebarThreadSortOrder = useClientSettings((s) => s.sidebarThreadSortOrder);
  const folderSortOrderById = useUiStateStore((store) => store.folderSortOrderById);
  const setFolderSortOrder = useUiStateStore((store) => store.setFolderSortOrder);
  const threadLastVisitedAtById = useUiStateStore((store) => store.threadLastVisitedAtById);
  const {
    pinThread,
    confirmAndUnpinThread,
    reorderPinnedThread,
    archiveThread,
    deleteThread,
    settleThread,
    unsettleThread,
    setThreadAutoSettle,
  } = useThreadActions();
  const updateThreadMetadata = useAtomCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const { copyToClipboard: copyPathToClipboard } = useCopyToClipboard<{ path: string }>({
    onCopy: ({ path }) => {
      toastManager.add({
        type: "success",
        title: "Path copied",
        description: path,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to copy path",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    },
  });
  const { copyToClipboard: copyBranchToClipboard } = useCopyToClipboard<{ branch: string }>({
    target: namedClipboardTarget("branch name"),
    onCopy: ({ branch }) => {
      toastManager.add({
        type: "success",
        title: "Branch copied",
        description: branch,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to copy branch",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    },
  });
  const { copyToClipboard: copyThreadIdToClipboard } = useCopyToClipboard<{ threadId: ThreadId }>({
    onCopy: ({ threadId }) => {
      toastManager.add({
        type: "success",
        title: "Thread ID copied",
        description: threadId,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to copy thread ID",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    },
  });
  const newThreadContext = useHandleNewThread();
  const openAddProjectCommandPalette = () => openCommandPalette({ open: "add-project" });
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const clearSelection = useThreadSelectionStore((s) => s.clearSelection);
  const setSelectionAnchor = useThreadSelectionStore((s) => s.setAnchor);
  const toggleThreadSelection = useThreadSelectionStore((s) => s.toggleThread);
  const rangeSelectTo = useThreadSelectionStore((s) => s.rangeSelectTo);
  const removeFromSelection = useThreadSelectionStore((s) => s.removeFromSelection);
  const markThreadUnread = useUiStateStore((s) => s.markThreadUnread);
  const projectExpandedById = useUiStateStore((store) => store.projectExpandedById);
  const setProjectExpanded = useUiStateStore((store) => store.setProjectExpanded);
  const routeTarget = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params),
  });
  const routeDraftThread = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getDraftSession(routeTarget.draftId) : null,
  );
  const routeThreadRef = (() => resolveActiveThreadRouteRef(routeTarget, routeDraftThread))();
  const routeThreadKey = routeThreadRef ? scopedThreadKey(routeThreadRef) : null;

  const environmentLabelById = (() =>
    new Map(
      environments.map((environment) => [environment.environmentId, environment.label] as const),
    ))();
  const environmentMachineById = (() =>
    new Map(
      environments.map(
        (environment) =>
          [
            environment.environmentId,
            resolveEnvironmentMachineKind(environment.serverConfig),
          ] as const,
      ),
    ))();
  // The machines hidden with the title row's environment filter drop out of every list below.
  const excludedEnvironmentIdList = useUiStateStore((store) => store.sidebarExcludedEnvironmentIds);
  const excludedEnvironmentIds = new Set(excludedEnvironmentIdList);
  const hasEnvironmentFilter = excludedEnvironmentIds.size > 0;
  const projectGroups = useSidebarProjectGroups(excludedEnvironmentIds);
  const projectGroupsRef = useRef(projectGroups);
  useLayoutEffect(() => {
    projectGroupsRef.current = projectGroups;
  }, [projectGroups]);
  const serverConfigs = useAtomValue(environmentServerConfigsAtom);
  // Threads on non-primary environments (T3 Connect, hosted) resolve their
  // provider entry from their own environment's config: default instance ids
  // are driver slugs, so a flat map would collide across environments.
  const providerEntriesByEnvironment = (() =>
    deriveProviderEntriesByEnvironment(
      [...serverConfigs].map(
        ([environmentId, config]) => [environmentId, config.providers] as const,
      ),
    ))();
  // Rows read the project record for its icon and cwd. Group labels can include
  // a repository owner or a different title, so they travel separately.
  const projectByKey = (() =>
    new Map(projects.map((project) => [`${project.environmentId}:${project.id}`, project])))();
  const projectDisplayNameByKey = (() =>
    new Map(
      projectGroups.flatMap((group) =>
        group.memberProjects.map(
          (project) => [`${project.environmentId}:${project.id}`, group.displayName] as const,
        ),
      ),
    ))();
  // Physical project (environment + id) to the logical folder it renders in.
  const folderKeyByPhysicalProjectKey = (() =>
    new Map(
      projectGroups.flatMap((group) =>
        group.memberProjectRefs.map(
          (projectRef) =>
            [`${projectRef.environmentId}:${projectRef.projectId}`, group.projectKey] as const,
        ),
      ),
    ))();

  const nowMinute = useNowMinute();

  // Project scope: one menu above the list narrows the tree to one folder.
  // The selection lives in the persisted UI store, so routes that unmount the
  // sidebar (Settings) and app restarts keep it.
  const projectScopeKey = useUiStateStore((store) => store.sidebarProjectScopeKey);
  const setProjectScopeKey = useUiStateStore((store) => store.setSidebarProjectScopeKey);
  const changeEnvironmentFilter = (next: ReadonlySet<EnvironmentId>) => {
    clearSelection();
    useUiStateStore.setState({ sidebarExcludedEnvironmentIds: [...next] });
  };
  const switchProject = useSwitchProjectScope();
  // {value, label} items let Base UI drive the combobox selection contract
  // while the popup search filters the same collection.
  const projectScopeItems = (() => [
    { value: "all", label: "All projects" },
    ...projectGroups.map((project) => ({
      value: project.projectKey,
      label: project.displayName,
    })),
  ])();
  // Same-named projects on two machines are only told apart by where they
  // live, so folders on another machine carry its icon once the catalog spans
  // more than one environment.
  const showProjectEnvironments = (() => projectGroupsSpanEnvironments(projectGroups))();
  const projectGroupByScopeKey = (() =>
    new Map(projectGroups.map((project) => [project.projectKey, project] as const)))();
  const selectedProjectScopeItem = (() =>
    projectScopeItems.find((item) => item.value === (projectScopeKey ?? "all")) ??
    projectScopeItems[0]!)();
  const [projectScopeMenuState, dispatchProjectScopeMenu] = useReducer(
    reduceSidebarProjectScopeMenuState,
    { open: false, query: "" },
  );
  const projectScopeFilter = useComboboxFilter();
  // "All projects" heads the list while the query is empty and drops out
  // while filtering, so it can't outrank a project match under autoHighlight.
  const filteredProjectScopeItems = (() =>
    filterSidebarProjectScopeItems({
      items: projectScopeItems,
      query: projectScopeMenuState.query,
      matches: (item, query) =>
        projectScopeFilter.contains(item, query, (candidate) => candidate.label),
    }))();
  const scopedProjectGroup = (() =>
    projectScopeKey === null
      ? null
      : (projectGroups.find((project) => project.projectKey === projectScopeKey) ?? null))();
  const scopedProjectKeys = (() =>
    scopedProjectGroup === null
      ? null
      : new Set(
          scopedProjectGroup.memberProjectRefs.map(
            (projectRef) => `${projectRef.environmentId}:${projectRef.projectId}`,
          ),
        ))();
  // A persisted scope whose project is gone falls back to all projects, but
  // only after every catalog environment has a live project snapshot.
  const allProjectSnapshotsReady = useAllEnvironmentProjectSnapshotsReady();
  useEffect(() => {
    // A project only an excluded machine holds is hidden, not gone.
    if (
      projectScopeKey !== null &&
      allProjectSnapshotsReady &&
      scopedProjectGroup === null &&
      !hasEnvironmentFilter
    ) {
      setProjectScopeKey(null);
    }
  }, [
    allProjectSnapshotsReady,
    hasEnvironmentFilter,
    projectScopeKey,
    scopedProjectGroup,
    setProjectScopeKey,
  ]);
  // Count-only subscription: the parent needs "are there draft rows" for the
  // empty state, while SidebarDraftBlock owns the per-keystroke content
  // subscription.
  const routeDraftIdForRows = routeTarget?.kind === "draft" ? routeTarget.draftId : null;
  const activeDraftSession = useComposerDraftStore((store) =>
    routeDraftIdForRows === null
      ? null
      : (store.draftThreadsByThreadKey[routeDraftIdForRows] ?? null),
  );
  const visibleDraftSessionCount = useComposerDraftStore((store) => {
    let count = 0;
    for (const [draftKey, session] of Object.entries(store.draftThreadsByThreadKey)) {
      if (session.promotedTo != null) {
        continue;
      }
      if (!composerDraftHasUserContent(store.draftsByThreadKey[draftKey])) {
        continue;
      }
      if (excludedEnvironmentIds.has(session.environmentId)) continue;
      if (
        scopedProjectKeys !== null &&
        !scopedProjectKeys.has(`${session.environmentId}:${session.projectId}`)
      ) {
        continue;
      }
      count += 1;
    }
    return count;
  });
  // Scope flips drop the selection: rows selected under the old scope may be
  // hidden now, and bulk actions must never count or touch invisible rows.
  const previousProjectScope = useRef(projectScopeKey);
  useEffect(() => {
    if (previousProjectScope.current === projectScopeKey) return;
    previousProjectScope.current = projectScopeKey;
    clearSelection();
  }, [clearSelection, projectScopeKey, previousProjectScope]);

  const openProjectSettings = (projectGroup: SidebarProjectSnapshot) => {
    if (isMobile) {
      setOpenMobile(false);
    }
    void router.navigate({
      to: "/projects/$projectKey",
      params: { projectKey: projectGroup.projectKey },
    });
  };
  // Anchor for the scope popup: the header search field, not its icon trigger.
  const headerSearchRef = useRef<HTMLDivElement | null>(null);
  // Safari can send a click after Ctrl+click opens settings. Ignore that one
  // selection, then clear the guard when the picker opens again.
  const suppressNextScopeChangeRef = useRef(false);
  const highlightedProjectScopeKeyRef = useRef<string | null>(null);
  const handleProjectSettings = (
    event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
    projectGroup: SidebarProjectSnapshot,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    suppressNextScopeChangeRef.current = true;
    dispatchProjectScopeMenu({ type: "project-settings-opened" });
    openProjectSettings(projectGroup);
  };

  // Every live thread in scope. Settled threads collapse into their folder's
  // Settled group; snoozed threads are ordinary rows.
  const visibleThreads = (() =>
    threads.filter(
      (thread) =>
        thread.archivedAt === null &&
        !excludedEnvironmentIds.has(thread.environmentId) &&
        isSidebarListedThread(thread) &&
        (scopedProjectKeys === null || scopedProjectKeys.has(physicalProjectKeyOf(thread))),
    ))();
  const isThreadUnseen = (thread: EnvironmentThreadShell) =>
    hasUnseenTurnCompletion({
      latestTurn: thread.latestTurn,
      lastVisitedAt: threadLastVisitedAtById[threadKeyOf(thread)],
    });
  // A RockBot chat sits in the scratch folder only to keep its agent out of every
  // repository, so rows name RockBot rather than "No project".
  const projectOfThread = (thread: SidebarThreadSummary) =>
    thread.kind === "orchestrator"
      ? null
      : (projectByKey.get(physicalProjectKeyOf(thread)) ?? null);
  const projectColorOfThread = (thread: SidebarThreadSummary) => {
    const group = projectGroupByScopeKey.get(
      folderKeyByPhysicalProjectKey.get(physicalProjectKeyOf(thread)) ?? "",
    );
    return group ? resolveProjectGroupColor(group) : null;
  };
  const projectNameOfThread = (thread: SidebarThreadSummary) =>
    thread.kind === "orchestrator"
      ? "RockBot"
      : (projectDisplayNameByKey.get(physicalProjectKeyOf(thread)) ?? null);
  // RockBot's chats stand in for the project tree while one of them is open.
  const rockBotChats = (() => rockBotChatsForRoute(threads, routeThreadRef))();
  const openRockBot = useOpenRockBot(rockBotChats?.[0]?.environmentId ?? null);
  const sidebarView = useUiStateStore((store) => store.sidebarView);
  const setSidebarView = (view: SidebarView) => {
    // A range picked in one view's order means nothing in the other's.
    clearSelection();
    useUiStateStore.setState({ sidebarView: view });
  };

  // Threads on servers without settlement support never classify as settled:
  // they could not be un-settled from here.
  const settledThreadKeys = (() => {
    const keys = new Set<string>();
    for (const thread of visibleThreads) {
      const supportsSettlement =
        serverConfigs.get(thread.environmentId)?.environment.capabilities.threadSettlement === true;
      if (isSidebarThreadSettled(thread, supportsSettlement)) keys.add(threadKeyOf(thread));
    }
    return keys;
  })();
  const settledThreadKeysRef = useRef(settledThreadKeys);
  useLayoutEffect(() => {
    settledThreadKeysRef.current = settledThreadKeys;
  }, [settledThreadKeys, settledThreadKeysRef]);
  const pinReorderableThreadKeys = (() => {
    const keys = new Set<string>();
    for (const thread of visibleThreads) {
      const capabilities = serverConfigs.get(thread.environmentId)?.environment.capabilities;
      if (capabilities?.threadPinning === true && capabilities.threadPinReorder === true) {
        keys.add(threadKeyOf(thread));
      }
    }
    return keys;
  })();

  // A dropped pinned row stays at its destination until every order-key write
  // lands (or one fails), so the list never snaps back mid-write.
  const [optimisticPinnedOrder, setOptimisticPinnedOrder] = useState<{
    readonly order: readonly string[];
    readonly assignedKeys: ReadonlyMap<string, string>;
  } | null>(null);
  if (
    optimisticPinnedOrder !== null &&
    [...optimisticPinnedOrder.assignedKeys].every(([threadKey, orderKey]) => {
      const thread = visibleThreads.find((candidate) => threadKeyOf(candidate) === threadKey);
      // A thread that left the pinned list releases the hold as well.
      return thread === undefined || thread.pinnedAt == null || thread.pinOrderKey === orderKey;
    })
  ) {
    setOptimisticPinnedOrder(null);
  }

  // Each folder's own order for its chats and their agents (Status by default).
  const folderSortOfThread = (thread: EnvironmentThreadShell): FolderSortOrder =>
    folderSortOrderById[folderKeyByPhysicalProjectKey.get(physicalProjectKeyOf(thread)) ?? ""] ??
    DEFAULT_FOLDER_SORT_ORDER;
  const tree = (() =>
    buildSidebarThreadTree({
      projects: scopedProjectGroup ? [scopedProjectGroup] : projectGroups,
      threads: visibleThreads,
      projectKeyOf: (group) => group.projectKey,
      threadKeyOf,
      parentKeyOf: sidebarParentThreadKey,
      folderKeyOf: (thread) =>
        folderKeyByPhysicalProjectKey.get(physicalProjectKeyOf(thread)) ?? "",
      isPinned: (thread) =>
        isSidebarThreadPinnedOnTop(thread, settledThreadKeys.has(threadKeyOf(thread))),
      sortPinned: (pinned) => {
        const sorted = sortPinnedThreadsForSidebar(pinned);
        return optimisticPinnedOrder === null
          ? sorted
          : orderItemsByPreferredIds({
              items: sorted,
              preferredIds: optimisticPinnedOrder.order,
              getId: threadKeyOf,
            });
      },
      sortRoots: (roots) => {
        const order = roots[0] ? folderSortOfThread(roots[0]) : DEFAULT_FOLDER_SORT_ORDER;
        return order === "status"
          ? sortThreads(roots, sidebarThreadSortOrder)
          : sortFolderChats(roots, order);
      },
      // Siblings share a project, so the first names the folder for all of them.
      sortChildren: (children) =>
        sortChatAgents(
          children,
          children[0] ? folderSortOfThread(children[0]) : DEFAULT_FOLDER_SORT_ORDER,
          agentGroupOf,
        ),
      isWorking: isThreadWorking,
    }))();
  const treeRef = useRef(tree);
  useLayoutEffect(() => {
    treeRef.current = tree;
  }, [tree, treeRef]);

  // Each folder: trees waiting on the user, active trees, then its settled
  // trees. A lead and its child agents move as one.
  const folderSectionsByKey = (() =>
    new Map(
      tree.folders.map(
        (folder) =>
          [
            folder.key,
            partitionSidebarFolderNodes(folder.nodes, {
              isSettled: (thread) => settledThreadKeys.has(threadKeyOf(thread)),
              isLive: isSidebarThreadLive,
              // Recent and Name are plain orders: no Needs you group on top.
              needsUser:
                (folderSortOrderById[folder.key] ?? DEFAULT_FOLDER_SORT_ORDER) === "status"
                  ? isSidebarThreadWaitingOnUser
                  : () => false,
              settledAtMs: (thread) => firstValidTimestampMs(resolveSettledThreadTimestamp(thread)),
            }),
          ] as const,
      ),
    ))();

  // Folder expansion persists with the other project preferences; child-agent
  // disclosure is session-local and open by default.
  const folderExpandedByKey = (() =>
    new Map(
      tree.folders.map(
        (folder) =>
          [
            folder.key,
            resolveProjectExpanded(
              projectExpandedById,
              projectExpansionPreferenceKeys(folder.project),
            ),
          ] as const,
      ),
    ))();
  // Child agents stay folded behind their lead's summary ("3 agents", "2 of 5
  // working") until the user opens that tree, one of them needs the user, or a
  // folder search matches inside it. A chevron click overrides that until the
  // open thread moves to another tree, which folds the sidebar back.
  const [threadExpansionOverrides, setThreadExpansionOverrides] = useState<
    ReadonlyMap<string, boolean>
  >(() => new Map());
  const autoExpandedLeadKeys = (() =>
    sidebarAutoExpandedLeadKeys(tree, {
      openThreadKey: routeThreadKey,
      needsUser: isSidebarThreadWaitingOnUser,
    }))();
  const toggleProjectFolder = (group: SidebarProjectSnapshot) => {
    const keys = projectExpansionPreferenceKeys(group);
    setProjectExpanded(
      keys,
      !resolveProjectExpanded(useUiStateStore.getState().projectExpandedById, keys),
    );
  };

  const revealedDraftId = useRef<string | null>(null);
  useEffect(() => {
    if (routeDraftIdForRows === null) {
      revealedDraftId.current = null;
      return;
    }
    if (activeDraftSession === null || revealedDraftId.current === routeDraftIdForRows) return;
    const folder = projectGroups.find((group) =>
      group.memberProjectRefs.some(
        (ref) =>
          ref.environmentId === activeDraftSession.environmentId &&
          ref.projectId === activeDraftSession.projectId,
      ),
    );
    if (!folder) return;
    revealedDraftId.current = routeDraftIdForRows;
    if (folderExpandedByKey.get(folder.projectKey) === false) {
      setProjectExpanded(projectExpansionPreferenceKeys(folder), true);
    }
  }, [
    activeDraftSession,
    folderExpandedByKey,
    projectGroups,
    routeDraftIdForRows,
    setProjectExpanded,
  ]);

  const threadByKey = (() =>
    new Map(visibleThreads.map((thread) => [threadKeyOf(thread), thread] as const)))();
  // Handlers read these through refs: depending on per-update Map identities
  // would give every row a fresh callback prop on each shell event and defeat
  // row memoization during streaming.
  const threadByKeyRef = useRef(threadByKey);
  useLayoutEffect(() => {
    threadByKeyRef.current = threadByKey;
  }, [threadByKey, threadByKeyRef]);

  // Opening a thread reveals it once: its folder and its parent agents open,
  // after which the user is free to collapse them again. Moving to another
  // tree drops the chevron overrides, so trees the user peeked into fold back.
  const revealedRouteThreadKeyRef = useRef<string | null>(null);
  const revealedRouteRootKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (routeThreadKey === null || revealedRouteThreadKeyRef.current === routeThreadKey) return;
    if (!threadByKey.has(routeThreadKey)) return;
    revealedRouteThreadKeyRef.current = routeThreadKey;
    const ancestors = sidebarThreadAncestorKeys(tree, routeThreadKey);
    const rootKey = ancestors.at(-1) ?? routeThreadKey;
    const sameTree = revealedRouteRootKeyRef.current === rootKey;
    revealedRouteRootKeyRef.current = rootKey;
    setThreadExpansionOverrides((current) => {
      if (current.size === 0) return current;
      if (!sameTree) return new Map();
      if (![routeThreadKey, ...ancestors].some((key) => current.has(key))) return current;
      const next = new Map(current);
      for (const key of [routeThreadKey, ...ancestors]) next.delete(key);
      return next;
    });
    const folderKey = tree.folderKeyByThreadKey.get(routeThreadKey);
    const folder = folderKey === undefined ? undefined : projectGroupByScopeKey.get(folderKey);
    if (folder && folderExpandedByKey.get(folder.projectKey) === false) {
      setProjectExpanded(projectExpansionPreferenceKeys(folder), true);
    }
    // A settled chat needs no reveal: a collapsed Settled group still shows the open chat's tree
    // (`folderViewByKey`). Opening the group here saved it open, so switching to a folder whose
    // latest chat was settled unfolded every settled chat for good.
  }, [
    folderExpandedByKey,
    projectGroupByScopeKey,
    routeThreadKey,
    setProjectExpanded,
    threadByKey,
    tree,
    revealedRouteRootKeyRef,
    revealedRouteThreadKeyRef,
  ]);

  const threadSearchInputRef = useRef<HTMLInputElement>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const clearSearchHistoryRef = useRef<HTMLButtonElement>(null);
  const recentSearches = useSearchQueryHistoryStore((state) => state.queries);
  const [searchHighlight] = useState(createSearchHighlight);
  const showRecentSearches = searchFocused && !isSearchingThreads && recentSearches.length > 0;
  const searchEnvironmentIds = (() =>
    environments
      .filter(
        (environment) =>
          environment.connection.phase === "connected" &&
          !excludedEnvironmentIds.has(environment.environmentId),
      )
      .map((environment) => environment.environmentId))();
  // useThreadSearch owns the debounce and the two-character floor.
  const threadSearch = useThreadSearch(searchEnvironmentIds, threadSearchQuery);
  const threadSearchMatchByKey = (() =>
    new Map(threadSearch.matches.map((match) => [threadSearchMatchKey(match), match] as const)))();
  // Ranked as the command palette ranks threads: by title, branch, project or pull request, then
  // threads listed only because their messages match.
  const { results: threadSearchResults, contentMatches: threadContentResults } = searchThreadList(
    // Inside RockBot, search finds RockBot chats.
    rockBotChats ?? visibleThreads,
    threadSearchQuery,
    new Map([...threadSearchMatchByKey.keys()].map((key) => [key, { leads: false }])),
    undefined,
    {
      projectTitleOf: projectNameOfThread,
      // Keeps the unvirtualized list bounded when a query matches a large project's name.
      titleLimit: 50,
    },
  );
  const searchResultKeys = showRecentSearches
    ? recentSearches
    : threadSearchResults.map(threadKeyOf);
  const readActiveSearchResultIndex = () =>
    activeSearchResultIndex(searchResultKeys, searchHighlight.getState().key, showRecentSearches);
  const highlightSearchResult = (index: number, isKeyboard: boolean) =>
    searchHighlight.setState({
      key: searchResultKeys[index] ?? null,
      isKeyboard,
      scrollIntoView: isKeyboard,
    });

  // One folder search at a time. It filters that folder's active and settled
  // threads (child agents included) by title, PR, and message text, reusing
  // the global search's matching.
  const [folderSearchState, setFolderSearch] = useState<{
    readonly folderKey: string;
    readonly query: string;
  } | null>(null);
  // A search on a folder that left the list (scope change, project removed)
  // simply stops applying.
  const folderSearch =
    folderSearchState !== null && folderSectionsByKey.has(folderSearchState.folderKey)
      ? folderSearchState
      : null;
  const folderSearchQuery = folderSearch?.query.trim() ?? "";
  const folderContentSearch = useThreadSearch(searchEnvironmentIds, folderSearchQuery);
  const folderContentMatchKeys = (() =>
    new Set(folderContentSearch.matches.map(threadSearchMatchKey)))();
  const folderSearchResult = (() => {
    if (folderSearch === null || folderSearchQuery.length === 0) return null;
    const sections = folderSectionsByKey.get(folderSearch.folderKey);
    if (!sections) return null;
    const matchedKeys = new Set(
      searchSidebarThreads(
        collectSidebarTreeThreads([...sections.needsYou, ...sections.active, ...sections.settled]),
        folderSearchQuery,
        folderContentMatchKeys,
      ).map(threadKeyOf),
    );
    return {
      folderKey: folderSearch.folderKey,
      ...filterSidebarFolderSections(sections, {
        matches: (key) => matchedKeys.has(key),
        isWorking: isThreadWorking,
      }),
    };
  })();
  const toggleFolderSearch = (group: SidebarProjectSnapshot) => {
    setFolderSearch((current) =>
      current?.folderKey === group.projectKey ? null : { folderKey: group.projectKey, query: "" },
    );
    const keys = projectExpansionPreferenceKeys(group);
    if (!resolveProjectExpanded(useUiStateStore.getState().projectExpandedById, keys)) {
      setProjectExpanded(keys, true);
    }
  };
  const closeFolderSearch = () => setFolderSearch(null);
  const changeFolderSearchQuery = (query: string) =>
    setFolderSearch((current) => (current ? { ...current, query } : current));
  const toggleSettledGroup = (folderKey: string) => {
    const key = settledGroupPreferenceKey(folderKey);
    setProjectExpanded(key, useUiStateStore.getState().projectExpandedById[key] !== true);
  };
  // A folder search shows every match, even inside a tree the user folded.
  const searchExpandedThreadKeys = (() =>
    folderSearchResult === null
      ? EMPTY_THREAD_KEYS
      : new Set(
          collectSidebarTreeThreads([
            ...folderSearchResult.needsYou,
            ...folderSearchResult.active,
            ...folderSearchResult.settled,
          ]).map(threadKeyOf),
        ))();
  const isThreadExpanded = (threadKey: string) =>
    searchExpandedThreadKeys.has(threadKey) ||
    (threadExpansionOverrides.get(threadKey) ?? autoExpandedLeadKeys.has(threadKey));
  // Rows get a stable toggle; it reads the current state through a ref.
  const isThreadExpandedRef = useRef(isThreadExpanded);
  useLayoutEffect(() => {
    isThreadExpandedRef.current = isThreadExpanded;
  }, [isThreadExpanded, isThreadExpandedRef]);
  const toggleThreadChildren = (threadKey: string) => {
    const expanded = isThreadExpandedRef.current(threadKey);
    setThreadExpansionOverrides((current) => new Map(current).set(threadKey, !expanded));
  };
  // A chat's Done group folds by default. A chevron click overrides that for the session;
  // opening a finished agent or a folder search opens it.
  const [doneExpansionOverrides, setDoneExpansionOverrides] = useState<
    ReadonlyMap<string, boolean>
  >(() => new Map());
  const routeDoneLeadKey = (() => {
    if (routeThreadKey === null) return null;
    const ancestors = sidebarThreadAncestorKeys(tree, routeThreadKey);
    if (ancestors.length === 0) return null;
    const agent = threadByKey.get(ancestors.length === 1 ? routeThreadKey : ancestors.at(-2)!);
    return agent && agentGroupOf(agent) === "done" ? ancestors.at(-1)! : null;
  })();
  const isDoneExpanded = (leadKey: string) =>
    folderSearchResult !== null ||
    (doneExpansionOverrides.get(leadKey) ?? leadKey === routeDoneLeadKey);
  // Changes only with the Done state, so only Done rows see a new callback.
  const toggleDoneGroup = (leadKey: string) =>
    setDoneExpansionOverrides((current) => new Map(current).set(leadKey, !isDoneExpanded(leadKey)));
  // One chat and its open agents in render order, with status groups under Status.
  const chatRowsOf = (node: SidebarThreadTreeNode<EnvironmentThreadShell>) =>
    flattenChatRows(node, {
      isExpanded: isThreadExpanded,
      groupOf: folderSortOfThread(node.thread) === "status" ? agentGroupOf : null,
      isDoneExpanded,
    });
  // Per chat (and agent with agents of its own), its agents by group. Rows get the four
  // numbers, so a memoized row re-renders only when its own counts move.
  const agentCountsByKey = (() => {
    const counts = new Map<string, AgentGroupCounts>();
    const visit = (node: SidebarThreadTreeNode<EnvironmentThreadShell>) => {
      if (node.children.length === 0) return;
      counts.set(node.key, countAgentGroups(node, agentGroupOf));
      node.children.forEach(visit);
    };
    tree.pinned.forEach(visit);
    for (const folder of tree.folders) folder.nodes.forEach(visit);
    return counts;
  })();
  const routeRootKey = (() =>
    routeThreadKey === null
      ? null
      : (sidebarThreadAncestorKeys(tree, routeThreadKey).at(-1) ?? routeThreadKey))();
  const routeFolderKey =
    routeRootKey === null ? null : (tree.folderKeyByThreadKey.get(routeRootKey) ?? null);
  // What each folder renders below its header. A collapsed Settled group still
  // shows the open thread's tree, so settling the thread you are reading never
  // hides it; a folder search opens the group when a match is inside.
  const folderViewByKey = (() => {
    const views = new Map<
      string,
      SidebarFolderSections<EnvironmentThreadShell> & {
        readonly settledCount: number;
        readonly settledOpen: boolean;
        readonly filtering: boolean;
      }
    >();
    for (const [folderKey, sections] of folderSectionsByKey) {
      const searched = folderSearchResult?.folderKey === folderKey ? folderSearchResult : null;
      const settledOpen = searched
        ? searched.settledHasMatch
        : projectExpandedById[settledGroupPreferenceKey(folderKey)] === true;
      const settled = searched?.settled ?? sections.settled;
      views.set(folderKey, {
        needsYou: searched?.needsYou ?? sections.needsYou,
        active: searched?.active ?? sections.active,
        settled: settledOpen ? settled : settled.filter((node) => node.key === routeRootKey),
        settledCount: settled.length,
        settledOpen,
        filtering: searched !== null,
      });
    }
    return views;
  })();

  const inboxVersion = useSyncExternalStore(inboxReturns.subscribe, inboxReturns.getSnapshot);
  // Inbox: every chat in scope but the settled ones, which stay in their folders. The open chat
  // shows even when settled, and even while its group is folded, so it never leaves the list.
  const inbox = (() => {
    const nodes = tree.folders
      .flatMap((folder) => folder.nodes)
      .filter((node) => !settledThreadKeys.has(node.key) || node.key === routeRootKey);
    return arrangeInbox(
      nodes,
      (thread) => ({
        needsUser: isSidebarThreadWaitingOnUser(thread),
        working: isThreadWorking(thread),
        failed: resolveSidebarThreadStatus(thread) === "failed",
        unseen: isThreadUnseen(thread),
      }),
      inboxVersion,
    );
  })();
  const isGroupExpanded = (id: string) => projectExpandedById[id] !== false;
  const toggleGroup = (id: string, expanded: boolean) => setProjectExpanded(id, expanded);
  const listedGroupNodes = (
    id: string,
    nodes: ReadonlyArray<SidebarThreadTreeNode<EnvironmentThreadShell>>,
  ) => (isGroupExpanded(id) ? nodes : nodes.filter((node) => node.key === routeRootKey));
  const inboxGroupLabel: Record<InboxGroup, string> = {
    "needs-you": gt`Needs you`,
    done: gt`Done`,
    working: gt`Working`,
    earlier: gt({ context: "sidebar group of chats already read" })`Earlier`,
  };
  // Rendered rows top to bottom: keyboard traversal, jump shortcuts, and
  // shift-range selection all follow what the user sees.
  const orderedThreadKeys = (() => {
    const keys: string[] = [];
    const push = (nodes: readonly SidebarThreadTreeNode<EnvironmentThreadShell>[]) => {
      for (const node of nodes) {
        for (const row of chatRowsOf(node)) if (row.kind === "thread") keys.push(row.key);
      }
    };
    push(listedGroupNodes(PINNED_GROUP_ID, tree.pinned));
    if (sidebarView === "inbox") {
      for (const group of INBOX_GROUPS) push(listedGroupNodes(inboxGroupId(group), inbox[group]));
      return keys;
    }
    for (const folder of tree.folders) {
      const view = folderViewByKey.get(folder.key);
      if ((folderExpandedByKey.get(folder.key) ?? true) && view) {
        push([...view.needsYou, ...view.active, ...view.settled]);
      }
    }
    return keys;
  })();
  const orderedThreadKeysRef = useRef(orderedThreadKeys);
  useLayoutEffect(() => {
    orderedThreadKeysRef.current = orderedThreadKeys;
  }, [orderedThreadKeys, orderedThreadKeysRef]);
  // handleNewThread is inherently unstable (depends on the projects list).
  const handleNewThreadRef = useRef(newThreadContext.handleNewThread);
  useLayoutEffect(() => {
    handleNewThreadRef.current = newThreadContext.handleNewThread;
  }, [newThreadContext.handleNewThread]);

  const jumpLabelByKey = (() => {
    const mapping = new Map<string, string>();
    for (const [index, threadKey] of orderedThreadKeys.entries()) {
      const jumpCommand = threadJumpCommandForIndex(index);
      if (!jumpCommand) break;
      const label = shortcutLabelForCommand(keybindings, jumpCommand);
      if (label) mapping.set(threadKey, label);
    }
    return mapping;
  })();

  const { openSplitWith } = useSplitActions();
  const navigateToThread = (threadRef: ScopedThreadRef) => {
    if (useThreadSelectionStore.getState().selectedThreadKeys.size > 0) {
      clearSelection();
    }
    setSelectionAnchor(scopedThreadKey(threadRef));
    if (isMobile) {
      setOpenMobile(false);
    }
    return router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
    });
  };

  // Dropping files on a row opens that thread and attaches the files there.
  // The composer only accepts drops for its OWN thread, so when the row is
  // not the open thread we stash the files and let ChatView hand them over
  // once the navigation actually lands; if the route bounced (thread gone),
  // nothing will consume them, so clear instead of surprising the user later.
  const queuePendingFileDrop = useSidebarPendingFileDropStore((s) => s.queuePendingFileDrop);
  const clearPendingFileDrop = useSidebarPendingFileDropStore((s) => s.clearPendingFileDrop);
  const handleThreadFileDrop = async (threadRef: ScopedThreadRef, files: File[]) => {
    const dropId = queuePendingFileDrop({ target: threadRef, files });
    // Key match alone is not "already there": during draft promotion the
    // resolved route key is the server thread while the URL is still the
    // draft route, and its composer would swallow the drop then discard it.
    const landedBefore =
      router.buildLocation({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(threadRef),
      }).pathname === router.state.location.pathname;
    if (landedBefore) return;
    try {
      await navigateToThread(threadRef);
      const landed =
        router.buildLocation({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        }).pathname === router.state.location.pathname;
      if (!landed) {
        clearPendingFileDrop(dropId);
      }
    } catch {
      clearPendingFileDrop(dropId);
    }
  };

  const navigateToDraft = (draftId: DraftId) => {
    // Unconditional: also drops a stale selection anchor left by plain-click
    // navigation, so a later shift-click starts fresh.
    clearSelection();
    if (isMobile) {
      setOpenMobile(false);
    }
    void router.navigate({ to: "/draft/$draftId", params: { draftId } });
  };

  const changeThreadSearch = (query: string) => {
    setThreadSearchQuery(query);
    searchHighlight.setState({ key: null, isKeyboard: false, scrollIntoView: true });
  };
  const clearThreadSearch = () => {
    useSearchQueryHistoryStore.getState().remember(threadSearchQuery);
    changeThreadSearch("");
  };
  // The query and its results stay, so the next result is one click away.
  const selectThreadSearchResult = (thread: EnvironmentThreadShell) => {
    useSearchQueryHistoryStore.getState().remember(threadSearchQuery);
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    // A row listed for a message match opens find on it, as the palette does.
    const match = threadContentResults.includes(thread)
      ? threadSearchMatchByKey.get(
          threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
        )
      : undefined;
    const query = threadSearch.query;
    void navigateToThread(ref);
    if (match) openThreadFindOnQuery(scopedThreadKey(ref), findForMessageMatch(match, query));
  };
  const handleThreadSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    // IME composition uses the same keys; committing a candidate must not
    // move the highlight or navigate away mid-compose.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === "Escape") event.stopPropagation();
      return;
    }
    if (event.key === "Escape") {
      const hasQuery = threadSearchQuery.length > 0;
      const isModified = event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
      // After a held Escape clears the field, its repeats must not close the sheet or page behind it.
      if (
        !isSearchingThreads &&
        !showRecentSearches &&
        !hasQuery &&
        (isModified || !event.repeat)
      ) {
        return;
      }
      event.stopPropagation();
      if (isModified) return;
      event.preventDefault();
      if (event.repeat) return;
      if (hasQuery) clearThreadSearch();
      else event.currentTarget.blur();
      return;
    }
    const count = searchResultKeys.length;
    if (count === 0) {
      if (event.key === "Enter" && isSearchingThreads)
        useSearchQueryHistoryStore.getState().remember(threadSearchQuery);
      return;
    }
    const activeIndex = readActiveSearchResultIndex();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const from = activeIndex < 0 && step < 0 ? 0 : activeIndex;
      highlightSearchResult((from + step + count) % count, true);
      return;
    }
    if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      if (showRecentSearches) {
        changeThreadSearch(recentSearches[activeIndex]!);
        return;
      }
      const result = threadSearchResults[activeIndex];
      if (result) selectThreadSearchResult(result);
    }
  };

  const [renamingThreadKey, setRenamingThreadKey] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");
  const startThreadRename = (threadRef: ScopedThreadRef, title: string) => {
    setRenamingThreadKey(scopedThreadKey(threadRef));
    setRenamingTitle(title);
  };
  const cancelThreadRename = () => setRenamingThreadKey(null);
  const commitThreadRename = (threadRef: ScopedThreadRef, title: string, originalTitle: string) => {
    void (async () => {
      const trimmed = title.trim();
      setRenamingThreadKey(null);
      if (trimmed.length === 0) {
        toastManager.add({ type: "warning", title: "Thread title cannot be empty" });
        return;
      }
      if (trimmed === originalTitle) return;
      const result = await updateThreadMetadata({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, title: trimmed },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to rename thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    })();
  };

  const handleThreadClick = (event: ReactMouseEvent, threadRef: ScopedThreadRef) => {
    if (isSidebarNestedLinkClick(event.target)) return;
    const isMac = isMacPlatform(navigator.platform);
    const isModClick = isMac ? event.metaKey : event.ctrlKey;
    const threadKey = scopedThreadKey(threadRef);
    if (isModClick) {
      event.preventDefault();
      toggleThreadSelection(threadKey);
      return;
    }
    if (event.shiftKey) {
      event.preventDefault();
      rangeSelectTo(threadKey, orderedThreadKeysRef.current);
      return;
    }
    if (event.altKey) {
      event.preventDefault();
      openSplitWith(threadRef);
      return;
    }
    if (isTrailingDoubleClick(event.detail)) {
      return;
    }
    navigateToThread(threadRef);
    if (routeThreadKey !== threadKey) return;
    const doc = event.currentTarget.ownerDocument;
    restoreFocusOnThreadReenter(threadRef, doc);
    if (renamingThreadKey === threadKey) return;
    // Focus left the row, so its own F2 rename cannot see the key; honour F2 as the next key.
    const disarm = () => {
      doc.removeEventListener("keydown", onNextKey, true);
      doc.removeEventListener("pointerdown", disarm, true);
    };
    const onNextKey = (keyEvent: KeyboardEvent) => {
      disarm();
      const thread = threadByKeyRef.current.get(threadKey);
      if (keyEvent.key !== "F2" || keyEvent.defaultPrevented || !thread) return;
      // Focus may be back in a terminal, which must not also send F2 to its program.
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      startThreadRename(threadRef, thread.title);
    };
    doc.addEventListener("keydown", onNextKey, true);
    doc.addEventListener("pointerdown", disarm, true);
  };

  const attemptPin = (threadRef: ScopedThreadRef) => {
    void (async () => {
      // Fresh pins take the top of the arranged run.
      const result = await pinThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to pin thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    })();
  };
  const attemptUnpin = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const result = await confirmAndUnpinThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to unpin thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    })();
  };
  // One settle per thread at a time: repeated menu picks must not dispatch a
  // second settle that fails and toasts a false error.
  const settlingThreadKeysRef = useRef(new Set<string>());
  const attemptSettle = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const threadKey = scopedThreadKey(threadRef);
      if (settlingThreadKeysRef.current.has(threadKey)) return;
      settlingThreadKeysRef.current.add(threadKey);
      const operation = await settlePromise(async () => {
        const result = await settleThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Failed to settle thread",
              description: error instanceof Error ? error.message : "An error occurred.",
            }),
          );
        }
      });

      settlingThreadKeysRef.current.delete(threadKey);

      if (operation._tag === "Failure") throw squashAtomCommandFailure(operation);
    })();
  };
  const attemptUnsettle = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const result = await unsettleThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to un-settle thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    })();
  };
  const attemptArchive = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const thread = readThreadShell(threadRef);
      if (confirmThreadArchive) {
        const api = readLocalApi();
        if (!api) return;
        // One archive, and one undo, takes the lead's agents where the server cascades.
        const takesAgents = archiveTakesAgents({
          key: scopedThreadKey(threadRef),
          cascades:
            serverConfigs.get(threadRef.environmentId)?.environment.capabilities
              .threadArchiveCascadesAgents === true,
          parentKeyByKey: tree.parentKeyByKey,
          threadOf: (key) => threadByKey.get(key),
          isTaken: (agent) =>
            agent.environmentId === threadRef.environmentId && !isSidebarThreadLive(agent),
        });
        const confirmed = await settlePromise(() =>
          api.dialogs.confirm(
            [
              `Archive thread "${thread?.title ?? "this thread"}"?`,
              ...(takesAgents ? [gt`Its agents are archived with it.`] : []),
            ].join("\n"),
          ),
        );
        if (confirmed._tag === "Failure" || !confirmed.value) return;
      }
      let didArchive = false;
      const result = await archiveThread(threadRef, {
        onArchived: () => {
          didArchive = true;
        },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: didArchive
              ? "Thread archived, but navigation failed"
              : "Failed to archive thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    })();
  };

  // Adapted from J3 Code (MIT): "Archive all" on a folder's Settled group. It always asks
  // first, whatever the single-archive confirmation setting says.
  const operableEnvironmentIds = useEnvironmentsWithScope(
    environments,
    AuthOrchestrationOperateScope,
  );
  const [archivingSettledFolderKey, setArchivingSettledFolderKey] = useState<string | null>(null);
  // A server that archives a lead's agents with it gets the lead alone, so one restore
  // brings the tree back; an older one still gets each agent, then the lead.
  const archiveCascadesAgents = (thread: SidebarThreadSummary) =>
    serverConfigs.get(thread.environmentId)?.environment.capabilities
      .threadArchiveCascadesAgents === true;
  const settledArchiveTreesOf = (folderKey: string, cascades = archiveCascadesAgents) =>
    settledArchiveTrees(
      folderSectionsByKey.get(folderKey)?.settled ?? [],
      (thread) => operableEnvironmentIds.has(thread.environmentId),
      cascades,
      (thread) => thread.environmentId,
    );
  const hasArchivableSettledTrees = (folderKey: string) =>
    settledArchiveTreesOf(folderKey).length > 0;
  const archiveAllSettled = (folderKey: string) => {
    void (async () => {
      const trees = settledArchiveTreesOf(folderKey);
      const api = readLocalApi();
      if (trees.length === 0 || !api) return;
      const count = trees.length;
      const question = gt`${plural(
        { count },
        {
          one: "Archive the settled thread?",
          other: part`Archive all ${{ count }} settled threads?`,
        },
      )}`;
      const confirmed = await settlePromise(() =>
        api.dialogs.confirm(
          [
            question,
            // Whole trees, whichever way they are sent.
            settledArchiveTreesOf(folderKey, () => false).some((tree) => tree.length > 1)
              ? gt`Their agents are archived with them. You can restore archived threads in Settings.`
              : gt`You can restore archived threads in Settings.`,
          ].join("\n"),
        ),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) return;
      setArchivingSettledFolderKey(folderKey);
      // A thread that came back to life while the question was open stays.
      const failures = await archiveSettledTrees(
        trees.filter((tree) => {
          const lead = tree.at(-1);
          return lead !== undefined && settledThreadKeysRef.current.has(threadKeyOf(lead));
        }),
        async (thread) =>
          (await archiveThread(scopeThreadRef(thread.environmentId, thread.id)))._tag !== "Failure",
      );
      setArchivingSettledFolderKey(null);
      if (failures > 0) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`${plural(
              { count: failures },
              {
                one: "1 settled thread could not be archived",
                other: part`${{ count: failures }} settled threads could not be archived`,
              },
            )}`,
          }),
        );
      }
    })();
  };

  // Pinned reorder: the only drag the sidebar offers. Rows on servers without
  // pin reordering render in place but cannot be picked up.
  const dragSensorRef = useRef<SidebarPointerSensor | null>(null);
  const finishPinnedDrag = () => {
    dragSensorRef.current = null;
  };
  const attachDragSensor = (sensor: SidebarPointerSensor) => {
    dragSensorRef.current = sensor;
  };
  const cancelPinnedDrag = () => {
    dragSensorRef.current?.cancel();
  };
  const dndSensors = useSensors(
    useSensor(SidebarPointerSensor, {
      distance: 6,
      onAttach: attachDragSensor,
      onFinish: finishPinnedDrag,
    }),
  );
  const pinnedKeys = (() => tree.pinned.map((node) => node.key))();
  // Hidden and filtered threads keep their keys: reserve those slots without
  // writing to them.
  const pinOrderKeysById = (() =>
    new Map(threads.map((thread) => [threadKeyOf(thread), thread.pinOrderKey ?? null])))();
  const handlePinnedDragEnd = (event: DragEndEvent) => {
    const movedId = String(event.active.id);
    const overId = event.over === null ? null : String(event.over.id);
    if (overId === null || overId === movedId) return;
    const from = pinnedKeys.indexOf(movedId);
    const to = pinnedKeys.indexOf(overId);
    if (from === -1 || to === -1) return;
    const nextOrder = arrayMove([...pinnedKeys], from, to);
    const assignments = planPinnedReorder({
      orderedIds: nextOrder.filter((key) => pinReorderableThreadKeys.has(key)),
      keysById: pinOrderKeysById,
      movedId,
    });
    if (assignments.length === 0) return;
    const hold = {
      order: nextOrder,
      assignedKeys: new Map(assignments.map(({ id, orderKey }) => [id, orderKey])),
    };
    // dnd-kit already shifted the rows on screen; a glide would replay the move.
    skipNextListFlip();
    setOptimisticPinnedOrder(hold);
    void (async () => {
      // Stop on failure; each successful key write remains a valid placement.
      for (const assignment of assignments) {
        const threadRef = parseScopedThreadKey(assignment.id);
        if (threadRef === null) continue;
        const result = await reorderPinnedThread(threadRef, assignment.orderKey);
        if (result._tag === "Success") continue;
        setOptimisticPinnedOrder((current) => (current === hold ? null : current));
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Failed to reorder pinned threads",
              description: error instanceof Error ? error.message : "An error occurred.",
            }),
          );
        }
        return;
      }
    })();
  };

  const handleMultiSelectContextMenu = async (position: { x: number; y: number }) => {
    const api = readLocalApi();
    if (!api) return;
    // Only keys whose rows are rendered right now: selections can outlive
    // their rows, and the labels must count only what the actions touch.
    const renderedKeys = new Set(orderedThreadKeysRef.current);
    const selectedThreadKeys = [...useThreadSelectionStore.getState().selectedThreadKeys];
    const threadKeys = selectedThreadKeys.filter((threadKey) => renderedKeys.has(threadKey));
    if (threadKeys.length === 0) return;
    const count = threadKeys.length;
    const selectedThreads = threadKeys.flatMap((threadKey) => {
      const thread = threadByKeyRef.current.get(threadKey);
      return thread ? [thread] : [];
    });
    const titleRegenerationThreads = selectedThreads.filter(
      (thread) =>
        serverConfigs.get(thread.environmentId)?.environment.capabilities
          .threadTitleRegeneration === true,
    );
    const regeneratableTitleThreads = titleRegenerationThreads.filter(
      (thread) => thread.titleRegeneration == null,
    );
    const titleRegenerationMenuItem = buildBulkTitleRegenerationContextMenuItem(
      {
        supportedCount: titleRegenerationThreads.length,
        actionableCount: regeneratableTitleThreads.length,
      },
      m,
    );
    // Unpin (k) counts only the pinned rows in pin-capable environments.
    const pinnedSelectedThreads = selectedThreads.filter(
      (thread) =>
        serverConfigs.get(thread.environmentId)?.environment.capabilities.threadPinning === true &&
        thread.pinnedAt != null,
    );
    const unpinMenuItem = buildBulkUnpinContextMenuItem(
      { pinnedCount: pinnedSelectedThreads.length },
      m,
    );
    const hasRunningThread = selectedThreads.some(
      (thread) => thread.session?.status === "running" && thread.session.activeTurnId != null,
    );
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        [
          ...(unpinMenuItem ? [unpinMenuItem] : []),
          ...(titleRegenerationMenuItem ? [titleRegenerationMenuItem] : []),
          { id: "mark-unread", label: `Mark unread (${count})` },
          { id: "archive", label: `Archive (${count})`, disabled: hasRunningThread },
          { id: "delete", label: `Delete (${count})`, destructive: true },
        ],
        position,
      ),
    );
    if (clicked._tag === "Failure") return;
    if (clicked.value === "unpin") {
      // Each unpin reports its own failure, like the single-row action.
      for (const thread of pinnedSelectedThreads) {
        attemptUnpin(scopeThreadRef(thread.environmentId, thread.id));
      }
      clearSelection();
      return;
    }
    if (clicked.value === "regenerate-title") {
      for (const thread of regeneratableTitleThreads) {
        const result = await updateThreadMetadata({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, regenerateTitle: true },
        });
        if (result._tag === "Success") continue;
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Failed to regenerate thread titles",
              description: error instanceof Error ? error.message : "An error occurred.",
            }),
          );
        }
        return;
      }
      clearSelection();
      return;
    }
    if (clicked.value === "mark-unread") {
      for (const threadKey of threadKeys) {
        const thread = threadByKeyRef.current.get(threadKey);
        markThreadUnread(threadKey, thread?.latestTurn?.completedAt);
      }
      clearSelection();
      return;
    }
    if (clicked.value === "archive") {
      if (confirmThreadArchive) {
        const confirmed = await settlePromise(() =>
          api.dialogs.confirm(`Archive ${count} thread${count === 1 ? "" : "s"}?`),
        );
        if (confirmed._tag === "Failure" || !confirmed.value) return;
      }
      const archiveOutcome = await archiveSelectedThreadEntries({
        entries: selectedThreads.map((thread) => ({
          threadKey: threadKeyOf(thread),
          threadRef: scopeThreadRef(thread.environmentId, thread.id),
        })),
        archive: ({ threadRef }, onArchived) => archiveThread(threadRef, { onArchived }),
      });
      const failure = archiveOutcome.mutationFailure ?? archiveOutcome.followupFailures[0];
      if (failure && !isAtomCommandInterrupted(failure)) {
        const error = squashAtomCommandFailure(failure);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: archiveOutcome.mutationFailure
              ? "Failed to archive threads"
              : "Threads archived, but navigation failed",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
      removeFromSelection(archiveOutcome.archivedThreadKeys);
      return;
    }
    if (clicked.value !== "delete") return;
    if (confirmThreadDelete) {
      const confirmed = await settlePromise(() =>
        api.dialogs.confirm(
          [
            `Delete ${count} thread${count === 1 ? "" : "s"}?`,
            "This permanently clears conversation history for these threads.",
          ].join("\n"),
          { variant: "destructive" },
        ),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) return;
    }
    const { deletedThreadKeys, firstFailure } = await deleteSelectedThreadEntries({
      entries: threadKeys.map((threadKey) => ({ threadKey })),
      delete: async ({ threadKey }, deletedThreadKeys) => {
        const thread = threadByKeyRef.current.get(threadKey);
        if (!thread) return null;
        return deleteThread(scopeThreadRef(thread.environmentId, thread.id), {
          deletedThreadKeys,
        });
      },
    });
    if (firstFailure !== null) {
      const firstError = squashAtomCommandFailure(firstFailure);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to delete threads",
          description: firstError instanceof Error ? firstError.message : "An error occurred.",
        }),
      );
    }
    removeFromSelection(
      getThreadKeysToDeselectAfterDelete(selectedThreadKeys, deletedThreadKeys, (threadKey) => {
        const threadRef = parseScopedThreadKey(threadKey);
        return threadRef !== null && readThreadShell(threadRef) !== null;
      }),
    );
  };

  const handleThreadContextMenu = (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
  ) => {
    void (async () => {
      const api = readLocalApi();
      if (!api) return;
      const threadKey = scopedThreadKey(threadRef);
      const selectionState = useThreadSelectionStore.getState();
      if (selectionState.hasSelection() && selectionState.selectedThreadKeys.has(threadKey)) {
        await handleMultiSelectContextMenu(position);
        return;
      }
      const thread = threadByKeyRef.current.get(threadKey);
      if (!thread) return;
      const threadWorkspacePath =
        thread.worktreePath ??
        projectByKey.get(physicalProjectKeyOf(thread))?.workspaceRoot ??
        null;
      const capabilities = serverConfigs.get(thread.environmentId)?.environment.capabilities;
      const isRegeneratingTitle = thread.titleRegeneration != null;
      const threadProjectGroup =
        projectGroupsRef.current.find((project) =>
          project.memberProjectRefs.some(
            (projectRef) =>
              projectRef.environmentId === thread.environmentId &&
              projectRef.projectId === thread.projectId,
          ),
        ) ?? null;
      // Settlement moves a whole tree by its lead, so child agents do not
      // offer it: settling one would change nothing visible. Snooze stays a
      // server feature the sidebar does not surface.
      const isChildAgent = treeRef.current.parentKeyByKey.has(threadKey);
      const clicked = await settlePromise(() =>
        api.contextMenu.show(
          [
            { id: "open-in-split" as const, label: "Open in split", icon: "columns-2" },
            // Upstream trimmed this from the shared thread menu; ViewCode's folder sidebar keeps it.
            ...(threadProjectGroup
              ? [
                  {
                    id: "filter-by-project" as const,
                    label:
                      projectScopeKey === threadProjectGroup.projectKey
                        ? "Show all projects"
                        : `Filter by ${threadProjectGroup.displayName}`,
                    icon: "folder-tree",
                  },
                ]
              : []),
            ...buildThreadActionMenuItems({
              canOperate: readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope),
              branch: thread.branch ?? null,
              isPinned: thread.pinnedAt != null,
              isSettled: settledThreadKeysRef.current.has(threadKey),
              autoSettleEnabled: thread.autoSettleDisabledAt == null,
              isSnoozed: false,
              canSnoozeNow: false,
              isRegeneratingTitle,
              canMoveWorkspace: canMoveThreadWorkspace(thread),
              canContinueElsewhere:
                threadCanStartHandoff(thread.handoff) &&
                readCanMoveThreads(threadRef.environmentId),
              isRunning:
                thread.session?.status === "running" && thread.session.activeTurnId != null,
              hasCompletedRun: canMarkLatestRunUnread(thread.latestRun),
              supports: {
                settlement: !isChildAgent && capabilities?.threadSettlement === true,
                autoSettleOptOut: !isChildAgent && capabilities?.threadAutoSettleOptOut === true,
                snooze: false,
                pinning: capabilities?.threadPinning === true,
                titleRegeneration: capabilities?.threadTitleRegeneration === true,
              },
              snoozePresets: [],
            }),
          ],
          position,
        ),
      );
      if (clicked._tag === "Failure") return;
      switch (clicked.value) {
        case "open-in-split":
          openSplitWith(threadRef);
          return;
        case "filter-by-project":
          // Picking the already-scoped project again returns to all projects.
          if (threadProjectGroup) {
            setProjectScopeKey(
              projectScopeKey === threadProjectGroup.projectKey
                ? null
                : threadProjectGroup.projectKey,
            );
          }
          return;
        case "project-settings":
          if (threadProjectGroup) openProjectSettings(threadProjectGroup);
          return;
        case "new-thread-on-branch": {
          // Explicit branch carry-over: reuse the thread's worktree when it
          // has one, otherwise its branch on the local checkout.
          const result = await settlePromise(() =>
            handleNewThreadRef.current(scopeProjectRef(thread.environmentId, thread.projectId), {
              branch: thread.branch,
              worktreePath: thread.worktreePath,
              envMode: thread.worktreePath ? "worktree" : "local",
              startFromOrigin: false,
            }),
          );
          if (result._tag === "Failure") {
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: "Could not create thread",
                description: error instanceof Error ? error.message : "An error occurred.",
              }),
            );
          }
          return;
        }
        case "pin":
          attemptPin(threadRef);
          return;
        case "unpin":
          attemptUnpin(threadRef);
          return;
        case "settle":
          attemptSettle(threadRef);
          return;
        case "unsettle":
          attemptUnsettle(threadRef);
          return;
        case "auto-settle:enabled":
        case "auto-settle:disabled": {
          const result = await setThreadAutoSettle(
            threadRef,
            clicked.value === "auto-settle:enabled",
          );
          if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: "Failed to update auto-settle",
                description: error instanceof Error ? error.message : "An error occurred.",
              }),
            );
          }
          return;
        }
        case "rename":
          startThreadRename(threadRef, thread.title);
          return;
        case "move-workspace":
          openThreadWorkspaceDialog(threadRef, "project");
          return;
        case "continue-elsewhere":
          openThreadHandoffDialog(threadRef);
          return;
        case "regenerate-title": {
          if (isRegeneratingTitle) return;
          const result = await updateThreadMetadata({
            environmentId: threadRef.environmentId,
            input: { threadId: threadRef.threadId, regenerateTitle: true },
          });
          if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: "Failed to regenerate thread title",
                description: error instanceof Error ? error.message : "An error occurred.",
              }),
            );
          }
          return;
        }
        case "mark-unread":
          markThreadUnread(threadKey, thread.latestTurn?.completedAt);
          return;
        case "copy-path":
          if (!threadWorkspacePath) {
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: "Path unavailable",
                description: "This thread does not have a workspace path to copy.",
              }),
            );
            return;
          }
          copyPathToClipboard(threadWorkspacePath, { path: threadWorkspacePath });
          return;
        case "copy-branch":
          if (thread.branch) {
            copyBranchToClipboard(thread.branch, { branch: thread.branch });
          }
          return;
        case "copy-thread-id":
          copyThreadIdToClipboard(thread.id, { threadId: thread.id });
          return;
        case "archive":
          attemptArchive(threadRef);
          return;
        case "delete": {
          if (confirmThreadDelete) {
            const confirmed = await settlePromise(() =>
              api.dialogs.confirm(
                [
                  `Delete thread "${thread.title}"?`,
                  "This permanently clears conversation history for this thread.",
                ].join("\n"),
                { variant: "destructive" },
              ),
            );
            if (confirmed._tag === "Failure" || !confirmed.value) return;
          }
          const result = await deleteThread(threadRef);
          if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: "Failed to delete thread",
                description: error instanceof Error ? error.message : "An error occurred.",
              }),
            );
          }
          return;
        }
        default:
          return;
      }
    })();
  };

  // New thread in a folder targets the member on this machine when the group
  // spans environments, otherwise its first member.
  const createThreadInProject = (group: SidebarProjectSnapshot) => {
    const member =
      group.memberProjects.find((candidate) => candidate.environmentId === primaryEnvironmentId) ??
      group.memberProjects[0];
    if (!member) return;
    if (isMobile) setOpenMobile(false);
    void (async () => {
      // No options: branch, worktree, and env mode come from the user's
      // configured defaults, never from the currently viewed thread.
      const result = await settlePromise(() =>
        handleNewThreadRef.current(scopeProjectRef(member.environmentId, member.id)),
      );
      if (result._tag === "Failure") {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Could not create thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    })();
  };
  const [iconPickerGroup, setIconPickerGroup] = useState<SidebarProjectSnapshot | null>(null);
  const handleProjectMenu = (group: SidebarProjectSnapshot, position: { x: number; y: number }) => {
    void (async () => {
      const api = readLocalApi();
      if (!api) return;
      const clicked = await settlePromise(() =>
        api.contextMenu.show<ProjectMenuAction>(
          [
            { id: "new-thread", label: "New thread", icon: "message-square-plus" },
            {
              id: "sort",
              label: "Sort chats and agents",
              children: FOLDER_SORT_ORDERS.map((order) => ({
                id: `sort:${order}` as const,
                label: FOLDER_SORT_ORDER_LABEL[order],
                checked:
                  (useUiStateStore.getState().folderSortOrderById[group.projectKey] ??
                    DEFAULT_FOLDER_SORT_ORDER) === order,
              })),
            },
            { id: "copy-path", label: "Copy path" },
            { id: "project-icon", label: "Change icon and color…" },
            { id: "project-color", label: "Project color…" },
            {
              id: "import-sessions",
              label: "Import past sessions…",
              icon: "clock",
              separatorBefore: true,
            },
            {
              id: "remove-imported-sessions",
              label: "Remove imported sessions…",
              icon: "archive",
            },
            {
              id: "project-settings",
              label: "Project settings",
              icon: "settings",
              separatorBefore: true,
            },
          ],
          position,
        ),
      );
      if (clicked._tag === "Failure") return;
      switch (clicked.value) {
        case "sort:status":
        case "sort:recent":
        case "sort:name":
          setFolderSortOrder(
            group.projectKey,
            FOLDER_SORT_ORDERS.find((order) => clicked.value === `sort:${order}`) ??
              DEFAULT_FOLDER_SORT_ORDER,
          );
          return;
        case "new-thread":
          createThreadInProject(group);
          return;
        case "copy-path":
          copyPathToClipboard(group.workspaceRoot, { path: group.workspaceRoot });
          return;
        case "import-sessions":
          openImportSessionsDialog({
            environmentId: group.environmentId,
            projectId: group.id,
            workspaceRoot: group.workspaceRoot,
            title: group.displayName,
          });
          return;
        case "remove-imported-sessions":
          openRemoveImportedSessionsDialog({
            title: group.displayName,
            projectRefs: group.memberProjectRefs,
          });
          return;
        case "project-icon":
          setIconPickerGroup(group);
          return;
        case "project-color":
          openProjectColorDialog(group.projectKey);
          return;
        case "project-settings":
          openProjectSettings(group);
          return;
        default:
          return;
      }
    })();
  };

  // Folder icon and color: the same picker as Project settings, saved on every
  // checkout of the group like a settings edit.
  const updateProjectGroup = useUpdateProjectGroup();
  const saveProjectIcon = (group: SidebarProjectSnapshot, projectIcon: ProjectIconOverride) =>
    updateProjectGroup(
      group,
      { faviconPath: null, projectIcon },
      `Could not change the icon for ${group.displayName}`,
    );

  // Thread jump (cmd+1..9) and prev/next traversal follow the rendered rows.
  const routeTerminalOpen = useTerminalUiStateStore((state) =>
    routeThreadRef
      ? selectThreadTerminalUiState(state.terminalUiStateByThreadKey, routeThreadRef).terminalOpen
      : false,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window keydown for thread navigation shortcuts using the current thread list
  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent, capture: boolean) => {
      if (event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen()) {
        return;
      }
      if (isInsideKeybindingCapture(event.target)) return;
      const command = resolveShortcutCommand(event, keybindings, {
        platform: navigator.platform,
        context: {
          terminalFocus: isTerminalFocused(),
          terminalOpen: routeTerminalOpen,
          modelPickerOpen: isModelPickerOpen(),
        },
      });
      const navigateToThreadKey = (targetThreadKey: string | null) => {
        if (!targetThreadKey) return false;
        const targetThread = threadByKey.get(targetThreadKey);
        if (!targetThread) return false;
        event.preventDefault();
        event.stopPropagation();
        navigateToThread(scopeThreadRef(targetThread.environmentId, targetThread.id));
        return true;
      };
      // Traversal runs before a focused editor can consume the key. Jumps wait for the
      // bubble phase, because focused widgets (the SSH host suggestions) claim them.
      const traversalDirection = capture ? threadTraversalDirectionFromCommand(command) : null;
      if (traversalDirection !== null) {
        navigateToThreadKey(
          resolveAdjacentThreadId({
            threadIds: orderedThreadKeys,
            currentThreadId: routeThreadKey,
            direction: traversalDirection,
          }),
        );
        return;
      }
      const jumpIndex = capture ? null : threadJumpIndexFromCommand(command ?? "");
      if (jumpIndex === null) return;
      navigateToThreadKey(orderedThreadKeys[jumpIndex] ?? null);
    };
    const onCaptureKeyDown = (event: KeyboardEvent) => onWindowKeyDown(event, true);
    const onBubbleKeyDown = (event: KeyboardEvent) => onWindowKeyDown(event, false);
    window.addEventListener("keydown", onCaptureKeyDown, true);
    window.addEventListener("keydown", onBubbleKeyDown);
    return () => {
      window.removeEventListener("keydown", onCaptureKeyDown, true);
      window.removeEventListener("keydown", onBubbleKeyDown);
    };
  }, [
    keybindings,
    navigateToThread,
    orderedThreadKeys,
    routeTerminalOpen,
    routeThreadKey,
    threadByKey,
  ]);

  // Hints show once the jump modifiers have been held for a moment, and hide on release.
  const showThreadJumpHints = useThreadJumpHintsVisible(keybindings, routeThreadRef);

  // New thread defaults to the project you're in (active thread's project,
  // falling back to the top project) — same resolution the command palette
  // uses.
  const handleNewThreadClick = (event?: ReactMouseEvent) => {
    // One project: nothing to pick, create immediately. Shift+click creates
    // directly in the current project even with several projects.
    if (
      event?.shiftKey ||
      shouldCreateNewThreadInCurrentProject(
        hasEnvironmentFilter,
        projectGroups.length,
        projectGroups.length,
      )
    ) {
      if (isMobile) setOpenMobile(false);
      void startNewThreadFromContext({
        activeDraftThread: newThreadContext.activeDraftThread,
        activeThread: newThreadContext.activeThread ?? undefined,
        defaultProjectRef: newThreadContext.defaultProjectRef,
        handleNewThread: newThreadContext.handleNewThread,
      });
      return;
    }
    if (isMobile) setOpenMobile(false);
    openCommandPalette({ open: "new-thread-in" });
  };

  // The button mirrors chat.new: in multi-project setups both route through
  // the command palette's "New thread in..." picker, and in single-project
  // setups both create immediately.
  const newThreadShortcutLabel =
    shortcutLabelForCommand(keybindings, "chat.new") ??
    (projectGroups.length <= 1 ? shortcutLabelForCommand(keybindings, "chat.newLocal") : undefined);
  const paletteShortcutLabel = shortcutLabelForCommand(keybindings, "commandPalette.toggle");
  // "New folder" creates a Git project from a name, on servers that keep a folder for those.
  const newFolderAvailable = environments.some(
    (environment) =>
      environment.connection.phase === "connected" &&
      environment.serverConfig?.newProjectsRoot != null,
  );
  const openNewFolder = () => {
    if (isMobile) setOpenMobile(false);
    openCommandPalette({ open: "new-project" });
  };

  const renderThreadRow = (
    entry: SidebarThreadRowEntry<EnvironmentThreadShell>,
    sortable: SortableNodeBag | undefined,
    settled: boolean,
    showProject = false,
  ) => {
    const { node } = entry;
    const thread = node.thread;
    const threadKey = node.key;
    const agentCounts = agentCountsByKey.get(threadKey);
    return (
      <SidebarThreadRow
        key={threadKey}
        thread={thread}
        depth={entry.depth}
        isLastSibling={entry.isLastSibling}
        guides={entry.guides.map((continues) => (continues ? "1" : "0")).join("")}
        descendantCount={node.descendantCount}
        workingDescendantCount={node.workingDescendantCount}
        agentRecord={agentRecordOf(thread)}
        agentsWorking={agentCounts?.working ?? 0}
        agentsNeedYou={agentCounts?.["needs-you"] ?? 0}
        agentsFailed={agentCounts?.failed ?? 0}
        agentsDone={agentCounts?.done ?? 0}
        childrenExpanded={isThreadExpanded(threadKey)}
        onToggleChildren={toggleThreadChildren}
        isPinned={thread.pinnedAt != null}
        pinningSupported={
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadPinning === true
        }
        settled={settled}
        showProject={showProject}
        projectColor={showProject ? projectColorOfThread(thread) : null}
        isActive={routeThreadKey === threadKey}
        openPullRequestsInRightPanel={routeThreadRef !== null}
        jumpLabel={showThreadJumpHints ? (jumpLabelByKey.get(threadKey) ?? null) : null}
        currentEnvironmentId={primaryEnvironmentId}
        showMachine={showProjectEnvironments}
        environmentLabel={environmentLabelById.get(thread.environmentId) ?? null}
        environmentMachine={environmentMachineById.get(thread.environmentId) ?? "server"}
        project={projectOfThread(thread)}
        projectDisplayName={projectNameOfThread(thread)}
        providerEntryByInstanceId={
          providerEntriesByEnvironment.get(thread.environmentId) ?? EMPTY_PROVIDER_ENTRIES
        }
        nowMinute={nowMinute}
        onThreadClick={handleThreadClick}
        onThreadActivate={navigateToThread}
        onStartRename={startThreadRename}
        onRenameTitleChange={setRenamingTitle}
        onCommitRename={commitThreadRename}
        onCancelRename={cancelThreadRename}
        isRenaming={renamingThreadKey === threadKey}
        renamingTitle={renamingThreadKey === threadKey ? renamingTitle : ""}
        onContextMenu={handleThreadContextMenu}
        onPin={attemptPin}
        onUnpin={attemptUnpin}
        onArchive={attemptArchive}
        onFileDropThreads={handleThreadFileDrop}
        dragListeners={entry.depth === 0 ? sortable?.listeners : undefined}
        isDragging={entry.depth === 0 ? sortable?.isDragging : undefined}
      />
    );
  };
  // A top-level thread and its expanded child agents travel as one list item,
  // so dragging a pinned parent carries its children with it.
  const renderThreadNode = (
    node: SidebarThreadTreeNode<EnvironmentThreadShell>,
    sortable?: SortableNodeBag,
    settled = false,
    showProject = false,
  ) => {
    const rows = chatRowsOf(node);
    return (
      <li
        key={node.key}
        ref={sortable?.setNodeRef}
        className={cn("list-none", sortable?.isDragging && "relative z-20")}
        style={
          sortable
            ? {
                transform: CSS.Translate.toString(sortable.transform),
                transition: sortable.transition,
              }
            : undefined
        }
      >
        {/* Always a nested list, so expanding child agents never remounts the parent row. */}
        <ul role="group" className="flex flex-col">
          {rows.map((entry) =>
            entry.kind === "group" ? null : (
              <li key={entry.key} className="list-none">
                {entry.kind === "thread" ? (
                  renderThreadRow(entry.row, sortable, settled, showProject)
                ) : (
                  <SidebarDoneGroupRow
                    leadKey={entry.leadKey}
                    count={entry.count}
                    expanded={entry.expanded}
                    onToggle={toggleDoneGroup}
                  />
                )}
              </li>
            ),
          )}
        </ul>
      </li>
    );
  };

  // Project scope for phones, where the rail is hidden. Anchored to the search field.
  const projectScopePicker = (
    <Combobox
      items={projectScopeItems}
      filteredItems={filteredProjectScopeItems}
      autoHighlight
      itemToStringLabel={(item) => item.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      open={projectScopeMenuState.open}
      onOpenChange={(open) => {
        if (open) suppressNextScopeChangeRef.current = false;
        dispatchProjectScopeMenu({ type: "open-changed", open });
      }}
      onItemHighlighted={(item) => {
        highlightedProjectScopeKeyRef.current = item?.value ?? null;
      }}
      value={selectedProjectScopeItem}
      onValueChange={(item) => {
        if (suppressNextScopeChangeRef.current) {
          suppressNextScopeChangeRef.current = false;
          return;
        }
        if (!item) return;
        const group =
          item.value === "all"
            ? null
            : projectGroups.find((project) => project.projectKey === item.value);
        if (group === undefined) setProjectScopeKey(item.value);
        else switchProject(group);
      }}
    >
      <ComboboxTrigger
        render={
          <SidebarHeaderIconButton
            label={
              scopedProjectGroup
                ? `Filter threads by project: ${scopedProjectGroup.displayName}`
                : "Filter threads by project"
            }
          />
        }
      >
        {scopedProjectGroup ? (
          // Wrapped so the button's direct-child svg color rule cannot override
          // a project's own icon color.
          <span className="flex shrink-0">
            <ProjectFavicon project={scopedProjectGroup} className="size-4" />
          </span>
        ) : (
          <FolderIcon className="size-4" />
        )}
      </ComboboxTrigger>
      <ComboboxPopup
        align="start"
        // Anchored to the search field, not the 28px trigger.
        anchor={headerSearchRef}
        className="max-w-[min(18rem,var(--available-width))] overflow-hidden"
      >
        <ComboboxSearchInput
          aria-label="Search projects"
          placeholder="Search projects..."
          value={projectScopeMenuState.query}
          onKeyDown={(event) => {
            if (
              event.defaultPrevented ||
              event.nativeEvent.isComposing ||
              event.ctrlKey ||
              event.altKey ||
              event.metaKey ||
              (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10"))
            ) {
              return;
            }
            // Combobox items use virtual focus: keyboard events
            // stay on this input, not on the highlighted option.
            const scopeKey = highlightedProjectScopeKeyRef.current;
            const project = scopeKey ? projectGroupByScopeKey.get(scopeKey) : null;
            if (project) handleProjectSettings(event, project);
          }}
          onChange={(event) =>
            dispatchProjectScopeMenu({
              type: "query-changed",
              query: event.target.value,
            })
          }
        />
        <ComboboxEmpty>No matching projects.</ComboboxEmpty>
        <ComboboxList>
          {(item: (typeof projectScopeItems)[number]) => {
            const project = projectGroupByScopeKey.get(item.value) ?? null;
            return (
              <ComboboxItem
                key={item.value}
                hideIndicator
                value={item}
                onContextMenu={(event) => {
                  if (project) handleProjectSettings(event, project);
                }}
              >
                {project ? (
                  <ProjectFavicon project={project} className="size-4 shrink-0" />
                ) : (
                  <FolderIcon className="size-4 shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate text-sm">{item.label}</span>
                {project && showProjectEnvironments ? (
                  <ProjectEnvironmentBadge
                    group={project}
                    primaryEnvironmentId={primaryEnvironmentId}
                    machineByEnvironmentId={environmentMachineById}
                  />
                ) : null}
                {project ? (
                  <Button
                    size="icon-xs"
                    variant="ghost-muted"
                    tabIndex={-1}
                    aria-hidden="true"
                    title={`Project settings for ${project.displayName}`}
                    className="ml-auto"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      void handleProjectSettings(event, project);
                    }}
                  >
                    <SettingsIcon className="size-3.5" />
                  </Button>
                ) : null}
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );

  // Every project renders a folder, so the list is only empty without projects.
  const hasAnyRows =
    tree.folders.length > 0 || tree.pinned.length > 0 || visibleDraftSessionCount > 0;

  return (
    <>
      <SidebarChromeHeader
        isElectron={isElectron}
        actions={
          // The rail is the project filter beside the sidebar; phones have no rail.
          projectGroups.length > 0 ? <div className="md:hidden">{projectScopePicker}</div> : null
        }
      />
      <SidebarContent
        className="min-h-full"
        fixedHeader={
          <SidebarGroup
            className="z-[1]"
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (
                next &&
                (event.currentTarget.contains(next) || next === clearSearchHistoryRef.current)
              ) {
                return;
              }
              setSearchFocused(false);
              if (showRecentSearches) searchHighlight.setState({ key: null, scrollIntoView: true });
            }}
          >
            <div className="flex flex-col gap-2">
              <SidebarThreadHeader
                actions={
                  <>
                    <ViewCodeEnvironmentFilter
                      environments={environments}
                      excludedEnvironmentIds={excludedEnvironmentIds}
                      machineByEnvironmentId={environmentMachineById}
                      primaryEnvironmentId={primaryEnvironmentId}
                      onChange={changeEnvironmentFilter}
                    />
                    <SidebarNewMenu
                      onNewChat={handleNewThreadClick}
                      newChatDisabled={projects.length === 0}
                      newChatShortcutLabel={newThreadShortcutLabel}
                      onNewFolder={newFolderAvailable ? openNewFolder : null}
                      onAddProject={openAddProjectCommandPalette}
                    />
                  </>
                }
                searchFieldRef={headerSearchRef}
                paletteShortcutLabel={paletteShortcutLabel}
                searchInputRef={threadSearchInputRef}
                searchQuery={threadSearchQuery}
                onSearchQueryChange={changeThreadSearch}
                onSearchFocus={() => setSearchFocused(true)}
                onSearchKeyDown={handleThreadSearchKeyDown}
                isSearching={isSearchingThreads}
                searchResultKeys={searchResultKeys}
                searchHighlight={searchHighlight}
                onClearSearch={clearThreadSearch}
              />
              {isSearchingThreads || showRecentSearches || rockBotChats !== null ? null : (
                <SidebarViewSwitch
                  view={sidebarView}
                  needsYou={inbox["needs-you"].length}
                  onChange={setSidebarView}
                />
              )}
            </div>
          </SidebarGroup>
        }
      >
        <SidebarGroup className="flex-1" role="presentation">
          {showRecentSearches ? (
            <>
              <SidebarRecentSearches
                queries={recentSearches}
                highlight={searchHighlight}
                onHighlight={(index) => {
                  if (readActiveSearchResultIndex() !== index) highlightSearchResult(index, false);
                }}
                onSelect={(query) => {
                  changeThreadSearch(query);
                  threadSearchInputRef.current?.focus();
                }}
              />
              <div className="mt-2 pl-0.5">
                <Button
                  ref={clearSearchHistoryRef}
                  size="xs-multiline"
                  variant="ghost-muted"
                  onPointerDown={(event) => event.preventDefault()}
                  onBlur={() => {
                    setSearchFocused(false);
                    searchHighlight.setState({ key: null, scrollIntoView: true });
                  }}
                  onClick={() => {
                    changeThreadSearch("");
                    useSearchQueryHistoryStore.getState().clear();
                    threadSearchInputRef.current?.focus();
                  }}
                >
                  <span className="text-xs font-normal opacity-75">{gt`Clear search history`}</span>
                </Button>
              </div>
            </>
          ) : isSearchingThreads ? (
            threadSearchResults.length > 0 ? (
              <TooltipProvider
                key="sidebar-thread-search-tooltips-150"
                delay={150}
                closeDelay={0}
                timeout={400}
              >
                <ul
                  id="sidebar-thread-search-results"
                  role="listbox"
                  aria-label="Thread search results"
                  className="flex flex-col gap-px"
                >
                  {threadSearchResults.map((thread, index) => {
                    const threadKey = threadKeyOf(thread);
                    return (
                      <SidebarSearchResultRow
                        key={threadKey}
                        thread={thread}
                        nowMinute={nowMinute}
                        project={projectOfThread(thread)}
                        projectDisplayName={projectNameOfThread(thread)}
                        environmentLabel={environmentLabelById.get(thread.environmentId) ?? null}
                        environmentMachine={
                          environmentMachineById.get(thread.environmentId) ?? "server"
                        }
                        providerEntryByInstanceId={
                          providerEntriesByEnvironment.get(thread.environmentId) ??
                          EMPTY_PROVIDER_ENTRIES
                        }
                        resultIndex={index}
                        resultKeys={searchResultKeys}
                        highlight={searchHighlight}
                        isRouteActive={routeThreadKey === threadKey}
                        searchMatch={
                          threadSearchMatchByKey.get(
                            threadSearchMatchKey({
                              environmentId: thread.environmentId,
                              threadId: thread.id,
                            }),
                          ) ?? null
                        }
                        searchQuery={threadSearch.query}
                        onHighlight={() => highlightSearchResult(index, false)}
                        onSelect={() => selectThreadSearchResult(thread)}
                        onFileDropThreads={handleThreadFileDrop}
                      />
                    );
                  })}
                </ul>
              </TooltipProvider>
            ) : (
              <p
                role="status"
                className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground"
              >
                {threadSearch.isPending
                  ? gt`Searching thread messages…`
                  : threadSearch.failed
                    ? gt`Couldn't search thread messages`
                    : gt`No threads found`}
              </p>
            )
          ) : rockBotChats !== null ? (
            <TooltipProvider
              key="sidebar-rockbot-tooltips-150"
              delay={150}
              closeDelay={0}
              timeout={400}
            >
              <SidebarRockBotHeader
                chatCount={rockBotChats.length}
                onNewChat={() => {
                  if (isMobile) setOpenMobile(false);
                  void openRockBot({ newChat: true });
                }}
              />
              <ul role="presentation" className="flex flex-col gap-px">
                {rockBotChats.map((chat) => (
                  <li key={threadKeyOf(chat)} className="list-none">
                    {renderThreadRow(
                      {
                        node: {
                          key: threadKeyOf(chat),
                          thread: chat,
                          children: [],
                          descendantCount: 0,
                          workingDescendantCount: 0,
                        },
                        depth: 0,
                        isLastSibling: true,
                        guides: [],
                      },
                      undefined,
                      false,
                    )}
                  </li>
                ))}
              </ul>
            </TooltipProvider>
          ) : (
            <TooltipProvider
              key="sidebar-thread-tooltips-150"
              delay={150}
              closeDelay={0}
              timeout={400}
            >
              {/* VoiceOver treats an exposed list as an interaction boundary,
                  which hides its rows from ordinary linear navigation. A
                  presentational list also makes its implicit listitems
                  presentational while preserving every descendant control.
                  The sidebar's navigation landmark carries the "Threads" name. */}
              <ul
                role="presentation"
                className="flex flex-col gap-px"
                ref={attachSidebarListAnimation}
              >
                <SidebarDraftBlock
                  key="draft-sessions"
                  projectDisplayNameByKey={projectDisplayNameByKey}
                  scopedProjectKeys={scopedProjectKeys}
                  routeDraftId={routeDraftIdForRows}
                  onNavigateToDraft={navigateToDraft}
                />
                {tree.pinned.length > 0 ? (
                  <>
                    <li className="list-none">
                      <SidebarGroupHeader
                        id={PINNED_GROUP_ID}
                        label={gt`Pinned`}
                        count={tree.pinned.length}
                        expanded={isGroupExpanded(PINNED_GROUP_ID)}
                        onToggle={toggleGroup}
                      />
                    </li>
                    <DndContext
                      sensors={dndSensors}
                      collisionDetection={closestCenter}
                      modifiers={[restrictToVerticalAxis, restrictToFirstScrollableAncestor]}
                      onDragEnd={handlePinnedDragEnd}
                    >
                      <SidebarDragLifecycle onUnmount={cancelPinnedDrag} />
                      <SortableContext items={pinnedKeys} strategy={verticalListSortingStrategy}>
                        {listedGroupNodes(PINNED_GROUP_ID, tree.pinned).map((node) => (
                          <SortablePinnedNode
                            key={node.key}
                            id={node.key}
                            disabled={
                              renamingThreadKey === node.key ||
                              !pinReorderableThreadKeys.has(node.key) ||
                              optimisticPinnedOrder !== null
                            }
                          >
                            {(bag) => renderThreadNode(node, bag, false, true)}
                          </SortablePinnedNode>
                        ))}
                      </SortableContext>
                    </DndContext>
                  </>
                ) : null}
                {sidebarView === "inbox"
                  ? INBOX_GROUPS.map((group) => {
                      const id = inboxGroupId(group);
                      const nodes = inbox[group];
                      return nodes.length === 0 ? null : (
                        <li key={id} className="list-none">
                          <SidebarGroupHeader
                            id={id}
                            label={inboxGroupLabel[group]}
                            count={nodes.length}
                            expanded={isGroupExpanded(id)}
                            onToggle={toggleGroup}
                          />
                          <ul
                            role="group"
                            aria-label={inboxGroupLabel[group]}
                            className="flex flex-col gap-px"
                            ref={attachSidebarListAnimation}
                          >
                            {listedGroupNodes(id, nodes).map((node) =>
                              renderThreadNode(
                                node,
                                undefined,
                                settledThreadKeys.has(node.key),
                                true,
                              ),
                            )}
                          </ul>
                        </li>
                      );
                    })
                  : null}
                {(sidebarView === "projects" ? tree.folders : []).map((folder) => {
                  const expanded = folderExpandedByKey.get(folder.key) ?? true;
                  const view = folderViewByKey.get(folder.key);
                  const sections = folderSectionsByKey.get(folder.key);
                  const searching = folderSearch?.folderKey === folder.key;
                  const activeDraft = !searching
                    ? resolveViewCodeActiveDraft({
                        draftId: routeDraftIdForRows,
                        session: activeDraftSession,
                        projectRefs: folder.project.memberProjectRefs,
                        threads: visibleThreads,
                      })
                    : null;
                  return (
                    <li
                      key={folder.key}
                      data-sidebar-folder=""
                      data-current={folder.key === routeFolderKey ? "" : undefined}
                      className="list-none"
                    >
                      <SidebarProjectFolderRow
                        group={folder.project}
                        expanded={expanded}
                        threadCount={
                          (sections?.needsYou.length ?? 0) + (sections?.active.length ?? 0)
                        }
                        showEnvironment={showProjectEnvironments}
                        primaryEnvironmentId={primaryEnvironmentId}
                        machineByEnvironmentId={environmentMachineById}
                        searching={searching}
                        sortOrder={folderSortOrderById[folder.key] ?? DEFAULT_FOLDER_SORT_ORDER}
                        needsYouCount={sections?.needsYou.length ?? 0}
                        workingCount={
                          sections?.active.filter(
                            (node) =>
                              node.thread.session?.status === "running" ||
                              node.workingDescendantCount > 0,
                          ).length ?? 0
                        }
                        onToggle={toggleProjectFolder}
                        onToggleSearch={toggleFolderSearch}
                        onNewThread={createThreadInProject}
                        onOpenMenu={handleProjectMenu}
                        onChooseIcon={setIconPickerGroup}
                      />
                      {expanded && searching ? (
                        <SidebarFolderSearchField
                          folderName={folder.project.displayName}
                          query={folderSearch.query}
                          onQueryChange={changeFolderSearchQuery}
                          onClose={closeFolderSearch}
                        />
                      ) : null}
                      {view &&
                      (activeDraft !== null ||
                        view.needsYou.length > 0 ||
                        view.active.length > 0 ||
                        view.settledCount > 0) ? (
                        // The folder folds on grid rows and unmounts its rows once closed; a
                        // folder that starts closed never mounts them.
                        <FoldFrame
                          folded={!expanded}
                          full={
                            <ul
                              role="group"
                              className="flex flex-col gap-px"
                              ref={attachSidebarListAnimation}
                            >
                              {activeDraft ? (
                                <ViewCodeActiveDraftRow
                                  key={activeDraft.draftId}
                                  draftId={activeDraft.draftId}
                                  session={activeDraft.session}
                                  project={projectByKey.get(
                                    `${activeDraft.session.environmentId}:${activeDraft.session.projectId}`,
                                  )}
                                  settings={
                                    serverConfigs.get(activeDraft.session.environmentId)?.settings
                                  }
                                  providerEntries={
                                    providerEntriesByEnvironment.get(
                                      activeDraft.session.environmentId,
                                    ) ?? EMPTY_PROVIDER_ENTRIES
                                  }
                                  onNavigate={navigateToDraft}
                                />
                              ) : null}
                              {view.needsYou.map((node) => renderThreadNode(node))}
                              {view.active.map((node) => renderThreadNode(node))}
                              {view.settledCount > 0 ? (
                                <li className="list-none">
                                  <SidebarSettledGroupRow
                                    folderKey={folder.key}
                                    count={view.settledCount}
                                    expanded={view.settledOpen}
                                    disabled={view.filtering}
                                    onToggle={toggleSettledGroup}
                                    onArchiveAll={
                                      !view.filtering && hasArchivableSettledTrees(folder.key)
                                        ? archiveAllSettled
                                        : undefined
                                    }
                                    archiving={archivingSettledFolderKey === folder.key}
                                  />
                                </li>
                              ) : null}
                              {view.settled.map((node) => renderThreadNode(node, undefined, true))}
                            </ul>
                          }
                        />
                      ) : expanded && view?.filtering ? (
                        <p
                          role="status"
                          className="py-1 pr-2 pl-9 text-2xs text-sidebar-muted-foreground"
                        >
                          {folderContentSearch.isPending
                            ? "Searching thread messages…"
                            : "No matching threads"}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </TooltipProvider>
          )}
          {!isSearchingThreads &&
          !showRecentSearches &&
          rockBotChats === null &&
          sidebarView === "inbox" &&
          projects.length > 0 &&
          !hasEnvironmentFilter &&
          tree.pinned.length === 0 &&
          INBOX_GROUPS.every((group) => inbox[group].length === 0) ? (
            <p
              role="status"
              className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground"
            >
              {gt`No open chats`}
            </p>
          ) : null}
          {!isSearchingThreads && !showRecentSearches && rockBotChats === null && !hasAnyRows ? (
            <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-xs text-muted-foreground/60">
              {projects.length === 0 ? (
                <>
                  <span>No projects yet</span>
                  <button
                    type="button"
                    onClick={openAddProjectCommandPalette}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-foreground/6 hover:text-sidebar-foreground"
                  >
                    <PlusIcon className="-mx-0.5 size-3" />
                    Add project
                  </button>
                </>
              ) : hasEnvironmentFilter ? (
                <>
                  <span>{gt`No threads in the selected environments`}</span>
                  <button
                    type="button"
                    onClick={() => changeEnvironmentFilter(new Set())}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-foreground/6 hover:text-sidebar-foreground"
                  >
                    {gt`Show all environments`}
                  </button>
                </>
              ) : (
                "No threads yet"
              )}
            </div>
          ) : null}
        </SidebarGroup>
      </SidebarContent>
      <SidebarChromeFooter isElectron={isElectron} />
      {iconPickerGroup ? (
        <Suspense fallback={null}>
          <ProjectIconPickerDialog
            current={iconPickerGroup.projectIcon ?? null}
            projectName={iconPickerGroup.title}
            open
            onOpenChange={(open) => {
              if (!open) setIconPickerGroup(null);
            }}
            onSelect={(icon) => saveProjectIcon(iconPickerGroup, icon)}
            logos={{
              environmentId: iconPickerGroup.environmentId,
              cwd: iconPickerGroup.workspaceRoot,
              savedPath: iconPickerGroup.faviconPath ?? null,
              onSelect: (faviconPath) =>
                void updateProjectGroup(
                  iconPickerGroup,
                  { faviconPath, projectIcon: null },
                  `Could not change the logo for ${iconPickerGroup.displayName}`,
                ),
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
