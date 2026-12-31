import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadGoal } from "@t3tools/contracts/viewcodeThreadMetadata";
import { contextMenuSourceOf } from "~/contextMenuSource";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { BotIcon } from "lucide-react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { flushSync } from "react-dom";
import { isTrailingDoubleClick } from "../Sidebar.logic";
import { Badge } from "../ui/badge";
import { toastManager } from "../ui/toast";
import { useThreadActionMenu } from "~/hooks/useThreadActionMenu";
import { readLocalApi } from "~/localApi";
import { threadEnvironment } from "../../state/threads";
import { canShareWithGuestAtom } from "./guestShareAvailability";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useAtomValue } from "@effect/atom-react";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { ProjectFavicon } from "../ProjectFavicon";
import { OpenThreadTabs, type ActiveTabExtras } from "../tabs/OpenThreadTabs";
import { useSplitPaneActions } from "../../splitView/SplitPaneContext";
import { SplitPaneControls } from "../../splitView/SplitPaneControls";
import type { ThreadGoalRunState } from "@t3tools/client-runtime/threadGoal";
import { ThreadGoalChip } from "./ThreadGoalChip";
import { cn } from "~/lib/utils";
import { GuestShareIndicator } from "./GuestShareControls";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

interface ChatHeaderProps {
  activeThreadEnvironmentId: EnvironmentId;
  activeThreadId: ThreadId;
  activeThreadTitle: string;
  threadGoal?: ThreadGoal | null;
  onEditThreadGoal?: () => void;
  threadGoalRunState?: ThreadGoalRunState;
  threadGoalRunBlockedReason?: string | null;
  onRunThreadGoal?: () => void;
  activeThreadLinkOrigin?: string | null | undefined;
  isServerThread: boolean;
  activeProject: EnvironmentProject | null;
  /** A RockBot chat: its tab carries RockBot's glyph, since its folder names no project. */
  isRockBot?: boolean;
  rightPanelOpen: boolean;
  actions?: ReactNode;
  /** Each header control occupies a 36px button plus its 8px gap. */
  toolbarControlCount?: number;
  /** Omitted where the project is a plain label: a thread pop-out starts no threads. */
  onNewThreadInProject?: (() => void) | undefined;
  onOpenProjectSettings?: (() => void) | undefined;
  onFindInThread?: ((threadRef: ScopedThreadRef) => void) | undefined;
}

function resolveRenameCommit(input: {
  readonly title: string;
  readonly originalTitle: string;
}): { action: "commit"; title: string } | { action: "reject-empty" } | { action: "noop" } {
  const trimmed = input.title.trim();
  if (trimmed.length === 0) return { action: "reject-empty" };
  if (trimmed === input.originalTitle) return { action: "noop" };
  return { action: "commit", title: trimmed };
}

// Desktop waits this long on a title click so a double-click can rename instead.
const TITLE_MENU_OPEN_DELAY_MS = 500;

export const ChatHeader = memo(function ChatHeader({
  activeThreadEnvironmentId,
  activeThreadId,
  activeThreadTitle,
  threadGoal,
  onEditThreadGoal,
  threadGoalRunState,
  threadGoalRunBlockedReason = null,
  onRunThreadGoal,
  activeThreadLinkOrigin,
  isServerThread,
  activeProject,
  isRockBot = false,
  rightPanelOpen,
  actions,
  toolbarControlCount,
  onOpenProjectSettings,
  onFindInThread,
}: ChatHeaderProps) {
  const splitPane = useSplitPaneActions();
  const gt = useGT();
  const m = useMessages();
  const activeProjectCwd = activeProject?.workspaceRoot ?? null;
  const activeThreadRef = scopeThreadRef(activeThreadEnvironmentId, activeThreadId);
  const canOperateThread = useEnvironmentScope(
    activeThreadEnvironmentId,
    AuthOrchestrationOperateScope,
  );
  const canShareWithGuest = useAtomValue(canShareWithGuestAtom(activeThreadEnvironmentId));
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const [renaming, setRenaming] = useState<{
    threadId: ThreadId;
    environmentId: EnvironmentId;
    title: string;
  } | null>(null);
  if (
    renaming !== null &&
    (renaming.threadId !== activeThreadId ||
      renaming.environmentId !== activeThreadEnvironmentId ||
      !canOperateThread)
  ) {
    setRenaming(null);
  }
  const renamingTitle =
    canOperateThread &&
    renaming?.threadId === activeThreadId &&
    renaming.environmentId === activeThreadEnvironmentId
      ? renaming.title
      : null;
  const renameCommittedRef = useRef(false);
  const tabsRef = useRef<HTMLDivElement>(null);
  const startRename = () => {
    if (
      !isServerThread ||
      !readEnvironmentScope(activeThreadEnvironmentId, AuthOrchestrationOperateScope)
    )
      return;
    renameCommittedRef.current = false;
    setRenaming({
      environmentId: activeThreadEnvironmentId,
      threadId: activeThreadId,
      title: activeThreadTitle,
    });
  };
  const closeRename = () => {
    flushSync(() => setRenaming(null));
    tabsRef.current
      ?.querySelector<HTMLElement>('[data-thread-tab][data-active="true"]')
      ?.focus({ preventScroll: true });
  };
  const commitRename = (title: string) => {
    setRenaming(null);
    if (!readEnvironmentScope(activeThreadEnvironmentId, AuthOrchestrationOperateScope)) return;
    const resolution = resolveRenameCommit({
      title,
      originalTitle: renamingTitle ?? activeThreadTitle,
    });
    if (resolution.action === "reject-empty") {
      toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
      return;
    }
    if (resolution.action === "noop") return;
    void updateThreadMetadata({
      environmentId: activeThreadEnvironmentId,
      input: { threadId: activeThreadId, title: resolution.title },
    }).then((result) => {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: gt`Failed to rename thread`,
          description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
        });
      }
    });
  };
  const { openMenu, closeMenu } = useThreadActionMenu({
    threadRef: isServerThread ? activeThreadRef : null,
    projectCwd: activeProjectCwd,
    onStartRename: startRename,
    onFind: onFindInThread,
    canShareWithGuest,
    shortcutLabel: (command) => shortcutLabelForCommand(keybindings, command),
  });
  const titleMenuAnchorRef = useRef<HTMLElement | null>(null);
  const titleMenuTimerRef = useRef<number | null>(null);
  const cancelPendingTitleMenu = () => {
    if (titleMenuTimerRef.current === null) return;
    clearTimeout(titleMenuTimerRef.current);
    titleMenuTimerRef.current = null;
  };
  useEffect(
    () => () => {
      if (titleMenuTimerRef.current === null) return;
      clearTimeout(titleMenuTimerRef.current);
      titleMenuTimerRef.current = null;
    },
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- a delayed menu belongs to the thread that was clicked, so it is dropped when the thread changes
    [activeThreadEnvironmentId, activeThreadId],
  );
  const openTitleMenuNow = () => {
    cancelPendingTitleMenu();
    const rect = titleMenuAnchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    openMenu({ x: rect.left, y: rect.bottom + 4 });
  };
  const openMenuFromTitle = (event: ReactMouseEvent<HTMLElement>) => {
    if (isTrailingDoubleClick(event.detail)) return;
    titleMenuAnchorRef.current = event.currentTarget;
    const clickedChevron =
      (event.target as HTMLElement).closest("[data-thread-title-chevron]") !== null;
    if (event.detail === 0 || clickedChevron || window.desktopBridge === undefined) {
      openTitleMenuNow();
      return;
    }
    cancelPendingTitleMenu();
    titleMenuTimerRef.current = window.setTimeout(() => {
      titleMenuTimerRef.current = null;
      openTitleMenuNow();
    }, TITLE_MENU_OPEN_DELAY_MS);
  };
  const handleTitleDoubleClick = (event: ReactMouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("[data-thread-title-chevron]") !== null) return;
    closeMenu();
    startRename();
  };
  const handleHeaderContextMenu = (event: ReactMouseEvent) => {
    if (renamingTitle !== null) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-chat-header-actions]")) return;
    const tab = target.closest("[data-thread-tab]");
    if (tab && tab.getAttribute("data-active") !== "true") return;
    if (!isServerThread && onOpenProjectSettings === undefined) return;
    event.preventDefault();
    if (!isServerThread) {
      const api = readLocalApi();
      if (!api) return;
      void api.contextMenu
        .show(
          [{ id: "project-settings", label: gt`Project settings`, icon: "settings" }],
          { x: event.clientX, y: event.clientY },
          contextMenuSourceOf(event),
        )
        .then((action) => {
          if (action === "project-settings") onOpenProjectSettings?.();
        });
      return;
    }
    openMenu({ x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
  };
  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      renameCommittedRef.current = true;
      commitRename(event.currentTarget.value);
      closeRename();
    } else if (event.key === "Escape") {
      event.preventDefault();
      renameCommittedRef.current = true;
      closeRename();
    }
  };
  const activeTabExtras: ActiveTabExtras = {
    ...(isRockBot
      ? { glyph: <BotIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> }
      : activeProject
        ? { glyph: <ProjectFavicon project={activeProject} className="size-3.5 shrink-0" /> }
        : {}),
    ...(renamingTitle === null
      ? {}
      : {
          renameField: (
            <input
              autoFocus
              aria-label={gt`Thread title`}
              className="min-w-0 flex-1 rounded-sm bg-transparent text-xs font-medium text-foreground outline-none ring-1 ring-inset ring-ring/50 focus:ring-ring"
              defaultValue={renamingTitle}
              onClick={(event) => event.stopPropagation()}
              onBlur={(event) => {
                if (renameCommittedRef.current) return;
                // Leaving by a control marked so abandons an unfinished title; every other blur saves it.
                if (
                  event.relatedTarget instanceof HTMLElement &&
                  event.relatedTarget.closest("[data-abandons-rename]")
                ) {
                  setRenaming(null);
                  return;
                }
                commitRename(event.currentTarget.value);
              }}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={handleRenameKeyDown}
            />
          ),
        }),
    ...(isServerThread
      ? {
          onClick: openMenuFromTitle,
          onDoubleClick: canOperateThread ? handleTitleDoubleClick : undefined,
          onBlur: cancelPendingTitleMenu,
          onKeyActivate: (anchor: HTMLElement) => {
            titleMenuAnchorRef.current = anchor;
            openTitleMenuNow();
          },
        }
      : {}),
  };
  return (
    <div
      className={cn(
        "@container/header-actions flex min-w-0 flex-1 items-center gap-2 sm:gap-3",
        rightPanelOpen ? "pr-10" : "pr-24",
      )}
      style={
        toolbarControlCount === undefined
          ? undefined
          : { paddingRight: `calc(${toolbarControlCount} * 2.75rem)` }
      }
      onContextMenu={handleHeaderContextMenu}
    >
      <div ref={tabsRef} className="min-w-0 flex-1" aria-label={gt`Thread`} role="group">
        <OpenThreadTabs
          activeRef={activeThreadRef}
          fallbackTitle={activeThreadTitle}
          paneOnly={splitPane !== null}
          activeExtras={activeTabExtras}
        />
      </div>
      {splitPane ? (
        <div data-chat-header-actions>
          <SplitPaneControls {...splitPane} />
        </div>
      ) : null}
      {threadGoal && onEditThreadGoal ? (
        <ThreadGoalChip
          goal={threadGoal}
          onEdit={onEditThreadGoal}
          disabled={!canOperateThread}
          {...(threadGoalRunState && onRunThreadGoal
            ? {
                run: {
                  state: threadGoalRunState,
                  blockedReason: threadGoalRunBlockedReason,
                  onRun: onRunThreadGoal,
                },
              }
            : {})}
        />
      ) : null}
      {renamingTitle === null && activeThreadLinkOrigin ? (
        <SharedTooltipTrigger
          render={<Badge variant="info" size="sm" />}
          label={
            <>
              <T>
                Started by an agent on <Var>{activeThreadLinkOrigin}</Var> through a linked
                environment.
              </T>
            </>
          }
        >
          <T>
            From <Var>{activeThreadLinkOrigin}</Var>
          </T>
        </SharedTooltipTrigger>
      ) : null}
      {isServerThread ? <GuestShareIndicator threadRef={activeThreadRef} /> : null}
      {actions}
    </div>
  );
});
