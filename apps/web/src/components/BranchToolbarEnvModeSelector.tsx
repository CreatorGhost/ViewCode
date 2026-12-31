import { ComposerControl } from "./chat/ComposerControl";
import { ComposerContextLabel } from "./ComposerContextLabel";
import { FolderGit2Icon, FolderGitIcon, FolderIcon } from "lucide-react";
import {
  memo,
  useId,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type SVGProps,
} from "react";
import { useGT, useMessages } from "gt-react";

import {
  resolveCurrentWorkspaceLabel,
  resolveEnvModeLabel,
  resolveLockedWorkspaceLabel,
  type EnvMode,
} from "./BranchToolbar.logic";
import { useComposerMenuProps } from "./chat/composerEventScope";
import { PreviousWorktreeItemContent } from "./PreviousWorktreeItemContent";
import { Popover, PopoverPopup, PopoverTrigger } from "./ui/popover";
import { useAtomValue } from "@effect/atom-react";
import { shortcutLabelForCommand } from "../keybindings";
import { primaryServerKeybindingsAtom } from "../state/server";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";

interface BranchToolbarEnvModeSelectorProps {
  forceNewWorktree?: boolean;
  envLocked: boolean;
  effectiveEnvMode: EnvMode;
  activeWorktreePath: string | null;
  onEnvModeChange: (mode: EnvMode) => void;
  previousWorktreeLabel?: string | null;
  previousWorktreeBranch?: string | null;
  onUsePreviousWorktree?: () => void;
  /** Rarely needed choices, such as the branch, shown under the tiles. */
  more?: ReactNode;
}

export const BranchToolbarEnvModeSelector = memo(function BranchToolbarEnvModeSelector({
  forceNewWorktree = false,
  envLocked,
  effectiveEnvMode,
  activeWorktreePath,
  onEnvModeChange,
  previousWorktreeLabel,
  previousWorktreeBranch = null,
  onUsePreviousWorktree,
  more,
}: BranchToolbarEnvModeSelectorProps) {
  const [open, setOpen] = useState(false);
  const gt = useGT();
  const m = useMessages();
  const composerFloatingLayerProps = useComposerMenuProps();
  const shortcutLabel = shortcutLabelForCommand(
    useAtomValue(primaryServerKeybindingsAtom),
    "composer.workspace",
  );
  const showPreviousWorktree = Boolean(previousWorktreeLabel && onUsePreviousWorktree);
  const stopContextMenuMouseDown = (event: ReactMouseEvent) => {
    if (event.button !== 0 || event.ctrlKey) {
      event.stopPropagation();
    }
  };

  if (envLocked || forceNewWorktree) {
    const lockedRow = (
      <span
        className="inline-flex h-7 min-w-0 items-center gap-1.5 border border-transparent px-1.75 font-normal text-muted-foreground/70 text-sm sm:h-6 sm:text-xs"
        data-composer-context-control
      >
        {activeWorktreePath ? (
          <FolderGitIcon className="size-3" />
        ) : effectiveEnvMode === "worktree" ? (
          <FolderGit2Icon className="size-3" />
        ) : (
          <FolderIcon className="size-3" />
        )}
        <ComposerContextLabel>
          <bdi dir="ltr">
            {forceNewWorktree
              ? resolveEnvModeLabel("worktree", m)
              : resolveLockedWorkspaceLabel(activeWorktreePath, effectiveEnvMode, m)}
          </bdi>
        </ComposerContextLabel>
      </span>
    );

    return (
      <SharedTooltipTrigger
        render={lockedRow}
        label={
          forceNewWorktree ? (
            gt`Each model starts in its own worktree.`
          ) : activeWorktreePath ? (
            <bdi dir="ltr">{activeWorktreePath}</bdi>
          ) : (
            resolveLockedWorkspaceLabel(activeWorktreePath, effectiveEnvMode, m)
          )
        }
      />
    );
  }

  const pick = (mode: EnvMode) => {
    onEnvModeChange(mode);
    setOpen(false);
  };
  const currentLabel =
    effectiveEnvMode === "worktree"
      ? resolveEnvModeLabel("worktree", m)
      : resolveCurrentWorkspaceLabel(activeWorktreePath, m);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        render={
          <PopoverTrigger
            render={<ComposerControl size="xs" />}
            className="min-w-0 shrink"
            aria-label={gt`Workspace`}
            data-composer-shortcut="composer.workspace"
            data-composer-context-control
            onMouseDownCapture={stopContextMenuMouseDown}
          />
        }
        label={
          <>
            {currentLabel}
            {shortcutLabel ? ` · ${shortcutLabel}` : null}
          </>
        }
      >
        {effectiveEnvMode === "worktree" ? (
          <FolderGit2Icon className="size-3" />
        ) : activeWorktreePath ? (
          <FolderGitIcon className="size-3" />
        ) : (
          <FolderIcon className="size-3" />
        )}
        <ComposerContextLabel>{currentLabel}</ComposerContextLabel>
      </SharedTooltipTrigger>
      <PopoverPopup
        {...composerFloatingLayerProps}
        aria-label={gt`Workspace`}
        side="top"
        align="start"
        padding="compact"
        className="w-[min(22rem,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <WorkspaceTile
              Art={FolderArt}
              label={resolveCurrentWorkspaceLabel(activeWorktreePath, m)}
              hint={gt`Edits your files directly.`}
              selected={effectiveEnvMode === "local"}
              onClick={() => pick("local")}
            />
            <WorkspaceTile
              Art={FolderCopyArt}
              label={resolveEnvModeLabel("worktree", m)}
              hint={gt`Your files stay untouched.`}
              selected={effectiveEnvMode === "worktree"}
              onClick={() => pick("worktree")}
            />
          </div>
          {showPreviousWorktree ? (
            <button
              type="button"
              className="flex cursor-pointer rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onClick={() => {
                onUsePreviousWorktree?.();
                setOpen(false);
              }}
            >
              <PreviousWorktreeItemContent branch={previousWorktreeBranch} />
            </button>
          ) : null}
          {more}
        </div>
      </PopoverPopup>
    </Popover>
  );
});

function WorkspaceArt({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 74 56"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {children}
    </svg>
  );
}

const FOLDER_PATH =
  "h13l5 6h24a3 3 0 0 1 3 3v21a3 3 0 0 1-3 3h-42a3 3 0 0 1-3-3v-27a3 3 0 0 1 3-3z";

/** Your own folder: In my folder. */
function FolderArt(props: SVGProps<SVGSVGElement>) {
  return (
    <WorkspaceArt {...props}>
      <path d={`M16 10${FOLDER_PATH}`} />
      <path d="M13 26h48" />
    </WorkspaceArt>
  );
}

/** Your folder, with a second one set off in front of it: In a separate copy. */
function FolderCopyArt(props: SVGProps<SVGSVGElement>) {
  return (
    <WorkspaceArt {...props}>
      <path d={`M10 5${FOLDER_PATH}`} opacity={0.45} />
      <path d={`M22 15${FOLDER_PATH}`} className="fill-popover" />
      <path d="M19 31h48" />
    </WorkspaceArt>
  );
}

function WorkspaceTile({
  Art,
  label,
  hint,
  selected,
  onClick,
}: {
  Art: (props: SVGProps<SVGSVGElement>) => ReactNode;
  label: string;
  hint: string;
  selected: boolean;
  onClick: () => void;
}) {
  const hintId = useId();
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={hintId}
      aria-pressed={selected}
      className="group flex cursor-pointer flex-col items-center rounded-xl border bg-card px-2.5 pt-3.5 pb-3 text-center outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset aria-pressed:border-primary aria-pressed:bg-primary/8"
      onClick={onClick}
    >
      <Art className="mb-2 h-12 w-16 shrink-0 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary group-aria-pressed:text-primary" />
      <span className="text-sm font-semibold">{label}</span>
      <span id={hintId} className="text-xs text-pretty text-muted-foreground">
        {hint}
      </span>
    </button>
  );
}
