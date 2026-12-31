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
    workspaceMode: source.worktree ? "worktree" : "root",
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
    workspaceStrategy: source.worktree
      ? { type: "worktree", baseRef: options.worktreeBaseRef, startFromOrigin: true }
      : { type: "root" },
    modelSelection: source.modelSelection,
    runtimeMode: source.runtimeMode,
    interactionMode: "default",
    creationSource: "web",
  };
}
