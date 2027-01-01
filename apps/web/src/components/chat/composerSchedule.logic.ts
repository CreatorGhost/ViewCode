import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ScheduledTaskUpsertInput } from "@t3tools/contracts/scheduledTask";

import {
  EMPTY_DRAFT,
  scheduleFromDraft,
  schedulePresetDraft,
  scheduledTaskTitleFromPrompt,
  type DraftState,
  type SchedulePreset,
} from "../settings/scheduledTasksSettings.logic";

/** What the composer's clock popover collects: a preset and when it runs. */
export interface ComposerScheduleChoice {
  readonly preset: SchedulePreset;
  readonly timeOfDay: string;
  /** A `datetime-local` value, read only by Once. */
  readonly runAt: string;
  /** 0 = Sunday, read only by Every week. */
  readonly weekday: number;
}

/** The composer's own state, which the task reuses instead of asking again. */
export interface ComposerScheduleSource {
  readonly prompt: string;
  readonly projectId: ProjectId;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  /** The composer is set to start its thread in a new worktree. */
  readonly worktree: boolean;
  /** The worktree the composer's chat already runs in, which the task then runs in too. */
  readonly worktreePath?: string | null;
}

/**
 * What the clock does with what the composer holds. A task carries text only, so with anything
 * attached the clock is shown disabled instead of saving the text without it.
 */
export function composerScheduleState(input: {
  readonly prompt: string;
  readonly attachmentCount: number;
}): "hidden" | "blocked" | "ready" {
  if (input.prompt.trim() === "") return "hidden";
  return input.attachmentCount === 0 ? "ready" : "blocked";
}

/**
 * Everything attached to the draft that a scheduled task would lose: files, and context whose
 * text is only a link in the prompt (terminal selections, review comments, page annotations).
 */
export function composerScheduleAttachmentCount(
  held: Readonly<
    Record<
      | "images"
      | "files"
      | "terminalContexts"
      | "previewAnnotations"
      | "reviewComments"
      | "threadContexts"
      | "environmentContexts",
      { readonly length: number }
    >
  >,
): number {
  return (
    held.images.length +
    held.files.length +
    held.terminalContexts.length +
    held.previewAnnotations.length +
    held.reviewComments.length +
    held.threadContexts.length +
    held.environmentContexts.length
  );
}

/** The choice as the task form's draft fields, so both save through the same conversion. */
function composerScheduleDraft(
  choice: ComposerScheduleChoice,
): Pick<DraftState, "scheduleMode" | "weekdays" | "timeOfDay" | "runAt" | "savedRunAt"> {
  const preset = schedulePresetDraft(
    { scheduleMode: "fixed", weekdays: new Set([choice.weekday]), runAt: "", savedRunAt: null },
    choice.preset,
  );
  return {
    ...preset,
    timeOfDay: choice.timeOfDay,
    ...(choice.preset === "once" ? { runAt: choice.runAt, savedRunAt: null } : {}),
  };
}

/** The form opened by More options: the composer's state and the choice so far. */
export function composerScheduleTemplate(
  source: ComposerScheduleSource,
  choice: ComposerScheduleChoice | null,
): Partial<DraftState> {
  return {
    prompt: source.prompt.trim(),
    projectId: source.projectId,
    modelSelection: source.modelSelection,
    runtimeMode: source.runtimeMode,
    ...(source.worktreePath
      ? { workspaceMode: "existing_worktree", existingWorktreePath: source.worktreePath }
      : { workspaceMode: source.worktree ? "worktree" : "root" }),
    ...(choice === null ? {} : composerScheduleDraft(choice)),
  };
}

/**
 * The save the clock sends: the same input the task form builds, with the composer's prompt,
 * project, model and workspace. Null when the chosen time is not a real one.
 */
export function composerScheduleInput(
  source: ComposerScheduleSource,
  choice: ComposerScheduleChoice,
  options: {
    /** The base branch for a worktree task, resolved the way the form resolves it. */
    readonly worktreeBaseRef: string;
    readonly sendThreadMode: boolean;
  },
): ScheduledTaskUpsertInput | null {
  const schedule = scheduleFromDraft({ ...EMPTY_DRAFT, ...composerScheduleDraft(choice) });
  const prompt = source.prompt.trim();
  if (schedule === null || !prompt) return null;
  return {
    title: scheduledTaskTitleFromPrompt(prompt),
    prompt,
    enabled: true,
    schedule,
    projectId: source.projectId,
    threadId: null,
    ...(options.sendThreadMode ? { threadMode: "new_thread" as const } : {}),
    workspaceStrategy: source.worktreePath
      ? { type: "existing_worktree", worktreePath: source.worktreePath }
      : source.worktree
        ? { type: "worktree", baseRef: options.worktreeBaseRef, startFromOrigin: true }
        : { type: "root" },
    modelSelection: source.modelSelection,
    runtimeMode: source.runtimeMode,
    interactionMode: "default",
    creationSource: "web",
  };
}
