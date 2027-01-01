import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { Link, useLocation, useNavigate, useParams, useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { BotIcon, FolderIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { memo } from "react";

import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { threadOwnNeed } from "@t3tools/shared/threadNeedsYou";

import { APP_BASE_NAME, APP_VERSION } from "~/branding";
import { cn } from "~/lib/utils";
import { useAppSettingsRoute } from "./useAppRailNavigation";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  sortProviderInstanceEntries,
} from "../../providerInstances";
import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { readLocalApi } from "../../localApi";
import { resolveProjectGroupColor } from "../../projectColor.logic";
import { projectAccentClassName } from "../../projectIconColors";
import { isHomeDraftOpen } from "../../homeDraft";
import { useClientSettings, useEnvironmentSettings } from "../../hooks/useSettings";
import {
  projectGroupsSpanEnvironments,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import {
  useQuietAllThreadShells,
  useQuietListedThreadShells,
} from "../../state/viewcodeThreadShells";
import { EMPTY_SERVER_PROVIDERS, serverEnvironment } from "../../state/server";
import { useUiStateStore } from "../../uiStateStore";
import { openConnectDeviceDialog } from "../connectPhone/ConnectPhoneDialog";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { openProjectColorDialog } from "../ProjectColorPicker";
import { ProjectFavicon } from "../ProjectFavicon";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { useEnvironmentStageLabel } from "../SidebarStageBackdrop";
import { T3Wordmark } from "../T3Wordmark";
import { useOpenPullRequests } from "../pullRequest/useOpenPullRequests";
import { useSidebarProjectGroups } from "../sidebar/useSidebarProjectGroups";
import { useSwitchProjectScope } from "../sidebar/useSwitchProjectScope";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  buildRailProjectActivity,
  buildRailUsageRings,
  railProjectLabel,
  railProjectMachine,
  resolveRailEnvironmentId,
} from "./appRail.logic";
import { RailUsageRingButton } from "./RailUsageRing";
import { useOpenRockBot } from "../rockbot/useOpenRockBot";
import { rockBotEnvironment } from "../../state/rockbot";
import { isRockBot } from "@t3tools/client-runtime/state/rockbot";

function RailButton(props: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  /** A toggle that stays lit while on (the selected project scope); colored icons hide `active`. */
  pressed?: boolean;
  /** Tooltip text when the accessible label carries more (a project's waiting count). */
  tooltip?: string;
  onContextMenu?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** A project button; the active project's tint rings it (viewcode-theme.css). */
  project?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={props.active || props.pressed ? "ghost" : "ghost-muted"}
            size="icon"
            aria-label={props.label}
            aria-pressed={props.pressed}
            data-pressed={props.pressed ? "" : undefined}
            data-rail-project={props.project ? "" : undefined}
            onClick={props.onClick}
            onContextMenu={props.onContextMenu}
          />
        }
      >
        {props.children}
      </TooltipTrigger>
      <TooltipPopup side="right">{props.tooltip ?? props.label}</TooltipPopup>
    </Tooltip>
  );
}

const RailProjectButton = memo(function RailProjectButton(props: {
  project: SidebarProjectSnapshot;
  selected: boolean;
  needsYou: number;
  working: number;
  /** Set when the folder is on another machine: that machine's kind, and "On <name>". */
  machineKind: EnvironmentMachineKind | null;
  machineDescription: string | null;
  onSelect: (project: SidebarProjectSnapshot) => void;
}) {
  const { project, needsYou, working } = props;
  const name = props.machineDescription
    ? `${project.displayName}, ${props.machineDescription}`
    : project.displayName;
  const navigate = useNavigate();
  const projectColor = resolveProjectGroupColor(project);
  // `contents` keeps the tile a direct rail item while handing it --project-accent for its fill.
  return (
    <span
      data-rail-colored={projectColor ? "" : undefined}
      className={cn("contents", projectColor && projectAccentClassName(projectColor))}
    >
      <RailButton
        label={railProjectLabel(name, { needsYou, working })}
        tooltip={name}
        pressed={props.selected}
        project
        onClick={() => props.onSelect(project)}
        onContextMenu={(event) => {
          event.preventDefault();
          const position = { x: event.clientX, y: event.clientY };
          void (async () => {
            const api = readLocalApi();
            if (!api) return;
            const clicked = await settlePromise(() =>
              api.contextMenu.show<"project-color" | "project-settings">(
                [
                  { id: "project-color", label: "Project color…" },
                  {
                    id: "project-settings",
                    label: "Project settings",
                    icon: "settings",
                  },
                ],
                position,
              ),
            );
            if (clicked._tag === "Failure") return;
            if (clicked.value === "project-color") openProjectColorDialog(project.projectKey);
            if (clicked.value === "project-settings") {
              void navigate({
                to: "/projects/$projectKey",
                params: { projectKey: project.projectKey },
              });
            }
          })();
        }}
      >
        <ProjectFavicon project={project} className="size-5" bareMonogram />
        {props.machineKind ? (
          <span
            aria-hidden
            data-rail-machine=""
            className="absolute -bottom-1 -left-1 flex size-3.5 items-center justify-center rounded-full bg-sidebar text-muted-foreground"
          >
            <EnvironmentMachineIcon kind={props.machineKind} className="size-2.5" />
          </span>
        ) : null}
        {needsYou > 0 ? (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-warning px-0.5 font-semibold text-3xs text-background tabular-nums leading-none ring-2 ring-sidebar"
          >
            {needsYou}
          </span>
        ) : working > 0 ? (
          <span
            aria-hidden
            className="absolute right-0.5 bottom-0.5 size-1.5 rounded-full bg-info"
          />
        ) : null}
      </RailButton>
    </span>
  );
});

/**
 * The sidebar's project scope as one button per project folder, in the scope menu's order. A
 * click narrows the thread sidebar (collapsed or not) and shows that folder's work, with amber
 * counts for threads waiting on the user and a static dot for working ones.
 */
const RailProjectSwitcher = memo(function RailProjectSwitcher() {
  // The sidebar's environment filter hides a machine's folders here too.
  const excludedEnvironmentIds = useUiStateStore((store) => store.sidebarExcludedEnvironmentIds);
  const projectGroups = useSidebarProjectGroups(new Set(excludedEnvironmentIds));
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const showMachines = projectGroupsSpanEnvironments(projectGroups);
  // The listed threads: a moved-away copy or a hidden tag's thread is not counted.
  const threads = useQuietListedThreadShells();
  const scopeKey = useUiStateStore((store) => store.sidebarProjectScopeKey);
  const switchProject = useSwitchProjectScope();
  const onRockBot = useRouteIsRockBot();
  const activityByProject = (() => buildRailProjectActivity(projectGroups, threads))();
  if (projectGroups.length === 0) return null;
  // A scope whose project is gone reads as All until the sidebar clears it. RockBot sits
  // outside every folder, so while it is open no folder (nor All) is lit.
  const selectedKey = onRockBot
    ? undefined
    : projectGroups.some((group) => group.projectKey === scopeKey)
      ? scopeKey
      : null;
  return (
    <>
      <RailButton
        label="All projects"
        pressed={selectedKey === null}
        onClick={() => switchProject(null)}
      >
        <FolderIcon />
      </RailButton>
      {projectGroups.map((project) => {
        const activity = activityByProject.get(project.projectKey);
        const machine = showMachines ? railProjectMachine(project, primaryEnvironmentId) : null;
        return (
          <RailProjectButton
            key={project.projectKey}
            project={project}
            selected={selectedKey === project.projectKey}
            needsYou={activity?.needsYou ?? 0}
            working={activity?.working ?? 0}
            machineKind={
              machine &&
              resolveEnvironmentMachineKind(
                environments.find((item) => item.environmentId === machine.environmentId)
                  ?.serverConfig ?? null,
              )
            }
            machineDescription={machine?.description ?? null}
            onSelect={switchProject}
          />
        );
      })}
    </>
  );
});

/** Pull Requests is the only destination the rings and Settings don't already cover. */
const RailPullRequestsButton = memo(function RailPullRequestsButton(props: { active: boolean }) {
  const openPullRequests = useOpenPullRequests();
  const { environments } = useEnvironments();
  const pullRequestsSupported = environments.some(
    (environment) => environment.serverConfig?.environment.capabilities.pullRequests === true,
  );
  if (!pullRequestsSupported) return null;
  return (
    <RailButton label="Pull Requests" active={props.active} onClick={() => void openPullRequests()}>
      <PullRequestGlyph.pullRequest />
    </RailButton>
  );
});

/** RockBot, the chat over every project. Its badge is the rail's "needs you" count in total. */
const RailRockBotButton = memo(function RailRockBotButton(props: { environmentId: EnvironmentId }) {
  const threads = useQuietListedThreadShells();
  const active = useRouteIsRockBot();
  const canOpen = useAtomValue(rockBotEnvironment.open.permissionAtom(props.environmentId));
  const openRockBot = useOpenRockBot(props.environmentId);
  if (!canOpen) return null;
  const needsYou = threads.filter(
    (thread) =>
      thread.environmentId === props.environmentId &&
      thread.archivedAt === null &&
      thread.source.kind !== "sidechat" &&
      threadOwnNeed(thread) !== null,
  ).length;
  return (
    <RailButton
      label={
        needsYou > 0 ? `RockBot, ${needsYou} ${needsYou === 1 ? "needs" : "need"} you` : "RockBot"
      }
      tooltip="RockBot"
      pressed={active}
      onClick={() => void openRockBot()}
    >
      <BotIcon />
      {needsYou > 0 ? (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-warning px-0.5 font-semibold text-3xs text-background tabular-nums leading-none ring-2 ring-sidebar"
        >
          {needsYou}
        </span>
      ) : null}
    </RailButton>
  );
});

/** Rings for the accounts of one environment; no polling, so a thread switch only re-derives. */
const RailUsageRings = memo(function RailUsageRings(props: { environmentId: EnvironmentId }) {
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(props.environmentId)) ??
    EMPTY_SERVER_PROVIDERS;
  const settings = useEnvironmentSettings(props.environmentId);
  const rings = (() =>
    buildRailUsageRings(
      sortProviderInstanceEntries(
        applyProviderInstanceSettings(deriveProviderInstanceEntries(providers), settings, null),
      ),
    ))();
  return rings.map((ring) => (
    <RailUsageRingButton
      key={`${props.environmentId}:${ring.entry.instanceId}`}
      ring={ring}
      environmentId={props.environmentId}
    />
  ));
});

/**
 * Where am I and a way Home, at the foot of the rail: the desktop sidebar header gave its brand row
 * to search, and the rail's top is under the window controls. The version is always in the
 * tooltip; the "Version pill" appearance setting also prints it under the mark.
 */
const RailHomeMark = memo(function RailHomeMark() {
  const gt = useGT();
  const router = useRouter();
  const stageLabel = useEnvironmentStageLabel();
  // The saved choice, not the theme-resolved mode: themes without artwork fall back to "pill".
  const showVersion =
    useClientSettings((settings) => settings.environmentIdentificationMode) === "pill";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to="/"
            aria-label={gt`ViewCode home`}
            data-rail-home=""
            className="mt-1 flex w-10 flex-col items-center gap-0.5 rounded-md py-1 text-muted-foreground outline-hidden ring-ring hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset"
            onClick={(event) => {
              // Modified clicks open another tab or window.
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              // Home would replace itself with this same draft, leaving a duplicate Back stop.
              if (isHomeDraftOpen(router)) event.preventDefault();
            }}
          />
        }
      >
        <T3Wordmark className="h-4 w-auto shrink-0 opacity-80" aria-hidden />
        {showVersion ? (
          <span aria-hidden className="max-w-full truncate text-3xs tabular-nums leading-none">
            {/^\d+\.\d+\.\d+/.exec(APP_VERSION)?.[0] ?? APP_VERSION}
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipPopup side="right">
        {[`${APP_BASE_NAME} ${APP_VERSION}`, stageLabel].filter(Boolean).join(" · ")}
      </TooltipPopup>
    </Tooltip>
  );
});

/** Whether the open thread is a RockBot chat. */
function useRouteIsRockBot(): boolean {
  const routeThreadId = useParams({ strict: false, select: (params) => params.threadId ?? null });
  const routeEnvironmentId = useParams({
    strict: false,
    select: (params) => params.environmentId ?? null,
  });
  const threads = useQuietAllThreadShells();
  return threads.some(
    (thread) =>
      thread.id === routeThreadId &&
      thread.environmentId === routeEnvironmentId &&
      isRockBot(thread.source),
  );
}

/** The open thread's environment, so a remote thread shows that server's limits. */
function useRailEnvironmentId(): EnvironmentId | null {
  const routeEnvironmentId = useParams({
    strict: false,
    select: (params) => params.environmentId ?? null,
  });
  const draftId = useParams({
    strict: false,
    select: (params) => params.draftId ?? null,
  });
  const draftEnvironmentId = useComposerDraftStore((store) =>
    draftId === null ? null : (store.getDraftSession(DraftId.make(draftId))?.environmentId ?? null),
  );
  return resolveRailEnvironmentId({
    routeEnvironmentId,
    draftEnvironmentId,
    primaryEnvironmentId: usePrimaryEnvironmentId(),
  });
}

/**
 * The slim always-visible rail at the far left (desktop and web; phones keep the sidebar sheet).
 * The sidebar toggle is the fixed titlebar control (AppSidebarLayout) that already sits over
 * the rail's top edge.
 */
export const AppRail = memo(function AppRail() {
  const railEnvironmentId = useRailEnvironmentId();
  const { onSettings, openSettings } = useAppSettingsRoute();
  const onPullRequests = useLocation({
    select: (location) => location.pathname.startsWith("/pull-requests"),
  });
  // Phones hide the rail; skip the switcher's thread scan there.
  const railVisible = useMediaQuery("md");
  return (
    <nav
      aria-label="App rail"
      data-app-rail=""
      className="relative z-20 hidden w-12 shrink-0 flex-col items-center border-sidebar-border border-r bg-sidebar pb-2 text-sidebar-foreground md:flex"
    >
      <div className="h-[var(--workspace-topbar-height)] w-full shrink-0 drag-region" />
      {/* Many projects scroll here; the bottom group never leaves the screen. */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto overscroll-contain py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {railVisible ? <RailProjectSwitcher /> : null}
      </div>
      <div className="flex flex-col items-center gap-1 pb-2">
        {railEnvironmentId ? <RailUsageRings environmentId={railEnvironmentId} /> : null}
      </div>
      <div className="flex flex-col items-center gap-1">
        {railEnvironmentId ? <RailRockBotButton environmentId={railEnvironmentId} /> : null}
        <RailButton label="Settings" active={onSettings} onClick={openSettings}>
          <SettingsIcon />
        </RailButton>
        <RailPullRequestsButton active={onPullRequests} />
        <RailButton label="Connect device" onClick={() => openConnectDeviceDialog()}>
          <span data-rail-phone="" className="contents">
            <MonitorSmartphoneIcon />
          </span>
        </RailButton>
        <RailHomeMark />
      </div>
    </nav>
  );
});
