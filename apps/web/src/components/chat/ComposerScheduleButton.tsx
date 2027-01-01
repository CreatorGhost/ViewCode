import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { nextLocalHour } from "@t3tools/client-runtime/scheduled-task-time-zone";
import {
  scheduleTimeZoneLabel,
  toDateTimeLocalValue,
} from "@t3tools/client-runtime/scheduled-task-time-zone";
import { scheduledTaskWorktreeBaseRef } from "@t3tools/client-runtime/scheduled-task-worktree";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { clampManagedRuntimeMode } from "@t3tools/contracts/managedPolicy";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ChevronLeftIcon, Clock3Icon } from "lucide-react";
import { memo, useState, type ReactNode, type SVGProps } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { useProject } from "../../state/entities";
import { useEnvironment } from "../../state/environments";
import { usePaginatedBranches } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { requestScheduledTaskCreate } from "../settings/scheduledTaskCreateRequest";
import {
  SCHEDULE_PRESET_LABELS,
  SCHEDULE_PRESETS,
  scheduleLabel,
  weekdayShortLabel,
  type SchedulePreset,
} from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  composerScheduleState,
  composerScheduleInput,
  composerScheduleTemplate,
  type ComposerScheduleChoice,
  type ComposerScheduleSource,
} from "./composerSchedule.logic";
import { composerFloatingLayerProps } from "./composerEventScope";

interface ComposerScheduleButtonProps {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly prompt: string;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  /** The composer is set to start its thread in a new worktree. */
  readonly worktree: boolean;
  /** The worktree this chat already runs in. */
  readonly worktreePath: string | null;
  readonly attachmentCount: number;
}

/**
 * The clock beside Send: runs what is typed later or on a repeat, as a scheduled task. Shown
 * only with text to schedule, in a project, where this user may save scheduled tasks; disabled
 * while anything is attached.
 */
export const ComposerScheduleButton = memo(function ComposerScheduleButton(
  props: ComposerScheduleButtonProps,
) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const permitted = useAtomValue(
    serverEnvironment.upsertScheduledTask.permissionAtom(props.environmentId),
  );
  const { projectId } = props;
  const state = composerScheduleState(props);
  if (!permitted || projectId === null || state === "hidden") return null;
  if (state === "blocked") {
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex" />}>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-sm"
            disabled
            aria-label={gt`Run this later`}
            data-composer-schedule-button
          >
            <Clock3Icon aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipPopup side="top">
          <T>Scheduled tasks cannot carry attachments</T>
        </TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon-sm"
                  aria-label={gt`Run this later`}
                  data-composer-schedule-button
                />
              }
            />
          }
        >
          <Clock3Icon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipPopup side="top">
          <T>Run this later</T>
        </TooltipPopup>
      </Tooltip>
      <PopoverPopup {...composerFloatingLayerProps} side="top" align="end" sideOffset={10}>
        {open ? (
          <ComposerSchedulePanel
            environmentId={props.environmentId}
            source={{
              prompt: props.prompt,
              projectId,
              modelSelection: props.modelSelection,
              runtimeMode: props.runtimeMode,
              worktree: props.worktree,
              worktreePath: props.worktreePath,
            }}
            onClose={() => setOpen(false)}
          />
        ) : null}
      </PopoverPopup>
    </Popover>
  );
});

/** Mounted only while open, so its queries cost nothing while the composer is just typing. */
function ComposerSchedulePanel(props: {
  readonly environmentId: EnvironmentId;
  readonly source: ComposerScheduleSource;
  readonly onClose: () => void;
}) {
  const { environmentId, source } = props;
  const gt = useGT();
  const messages = useMessages();
  const locale = useLocale();
  const navigate = useNavigate();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const environment = useEnvironment(environmentId);
  const capabilities = environment?.serverConfig?.environment.capabilities;
  const project = useProject(scopeProjectRef(environmentId, source.projectId));
  // Fixed times run in the server's time zone, so name it as the task form does.
  const tasksQuery = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
    messages,
  );
  const zone = scheduleTimeZoneLabel(tasksQuery.data?.timeZone);
  const baseRefs = usePaginatedBranches({
    environmentId,
    cwd: source.worktree ? (project?.workspaceRoot ?? null) : null,
    query: "",
  });
  // Until the project's refs load, a worktree task's base would save as `main`.
  const baseRefLoading = source.worktree && baseRefs.data === null;
  const upsertTask = useAtomCommand(serverEnvironment.upsertScheduledTask, {
    label: "scheduled task upsert",
  });
  const [saving, setSaving] = useState(false);
  const [choice, setChoice] = useState<ComposerScheduleChoice | null>(null);

  const pick = (preset: SchedulePreset) => {
    const now = new Date();
    setChoice({
      preset,
      timeOfDay: "09:00",
      runAt: toDateTimeLocalValue(nextLocalHour(now.getTime())),
      weekday: now.getDay(),
    });
  };

  const openForm = () => {
    requestScheduledTaskCreate({
      environmentId,
      template: composerScheduleTemplate(source, choice),
    });
    props.onClose();
    void navigate({ to: "/settings/scheduled-tasks", search: { environmentId } });
  };

  const submit = async () => {
    if (choice === null || saving || baseRefLoading) return;
    const input = composerScheduleInput(
      {
        ...source,
        // A mode above the administrator's ceiling would fail every run.
        runtimeMode:
          clampManagedRuntimeMode(environment?.serverConfig?.managedPolicy, source.runtimeMode) ??
          source.runtimeMode,
      },
      choice,
      {
        worktreeBaseRef: scheduledTaskWorktreeBaseRef("", baseRefs.refs),
        sendThreadMode: capabilities?.scheduledTaskThreadModes === true,
      },
    );
    if (input === null) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Invalid run time`,
          description: gt`Pick a date and time.`,
        }),
      );
      return;
    }
    setSaving(true);
    const result = await upsertTask({ environmentId, input });
    setSaving(false);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not save scheduled task`,
          description:
            error instanceof Error
              ? (thrownErrorMessage(error, messages) ?? error.message)
              : String(error),
        }),
      );
      return;
    }
    const { task } = result.value;
    props.onClose();
    const toastId = toastManager.add({
      type: "success",
      title: gt`Scheduled: ${{
        schedule: scheduleLabel(
          task.schedule,
          timestampFormat,
          tasksQuery.data?.timeZone,
          task.nextRunAt,
          messages,
          locale,
        ),
      }}`,
      actionProps: {
        children: gt({ context: "opens the scheduled task just created" })`Open`,
        onClick: () => {
          toastManager.close(toastId);
          void navigate({
            to: "/settings/scheduled-tasks",
            search: { environmentId, taskId: task.id },
          });
        },
      },
    });
  };

  if (choice === null) {
    return (
      <div className="w-72 space-y-3" data-composer-schedule-panel>
        <h2 className="text-sm font-semibold">
          <T>Run this…</T>
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {SCHEDULE_PRESETS.map((preset) =>
            // Older servers reject one-time schedules.
            preset === "once" && capabilities?.oneTimeSchedules !== true ? null : (
              <button
                key={preset}
                type="button"
                className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border bg-card px-2 pt-3 pb-2.5 text-center text-sm font-semibold outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset"
                onClick={() => pick(preset)}
              >
                <ScheduleArt
                  preset={preset}
                  className="h-12 w-16 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary"
                />
                {messages(SCHEDULE_PRESET_LABELS[preset])}
              </button>
            ),
          )}
        </div>
        <button
          type="button"
          className="cursor-pointer rounded-sm text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={openForm}
        >
          <T>More options…</T>
        </button>
      </div>
    );
  }

  const update = (patch: Partial<ComposerScheduleChoice>) =>
    setChoice((current) => (current === null ? current : { ...current, ...patch }));
  return (
    <form
      className="w-72 space-y-3"
      data-composer-schedule-panel
      onSubmit={(event) => {
        event.preventDefault();
        // The composer's own form must not send the message.
        event.stopPropagation();
        void submit();
      }}
    >
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          className="-ms-1.5"
          aria-label={gt`Back`}
          disabled={saving}
          onClick={() => setChoice(null)}
        >
          <ChevronLeftIcon aria-hidden="true" className="rtl:rotate-180" />
        </Button>
        <h2 className="text-sm font-semibold">{messages(SCHEDULE_PRESET_LABELS[choice.preset])}</h2>
      </div>
      <fieldset disabled={saving} className="min-w-0 space-y-3">
        {choice.preset === "weekly" ? (
          <ToggleGroup
            variant="outline"
            size="sm"
            className="w-full"
            aria-label={gt`Day to run`}
            value={[String(choice.weekday)]}
            onValueChange={(values) => {
              if (values[0] !== undefined) update({ weekday: Number(values[0]) });
            }}
          >
            {WEEKDAY_ORDER.map((day) => (
              <Toggle key={day} value={String(day)} className="min-w-0 flex-1">
                {weekdayShortLabel(day, locale)}
              </Toggle>
            ))}
          </ToggleGroup>
        ) : null}
        {choice.preset === "once" ? (
          <Field label={gt({ context: "a date and time" })`Run on`} htmlFor="composer-schedule-at">
            <Input
              type="datetime-local"
              id="composer-schedule-at"
              nativeInput
              className="w-52"
              value={choice.runAt}
              onChange={(event) => update({ runAt: event.target.value })}
            />
          </Field>
        ) : (
          <Field label={gt`Run at`} htmlFor="composer-schedule-at">
            <Input
              type="time"
              id="composer-schedule-at"
              nativeInput
              className="w-32"
              value={choice.timeOfDay}
              onChange={(event) => update({ timeOfDay: event.target.value })}
            />
            {zone === undefined ? null : (
              <span className="text-xs text-muted-foreground">{zone}</span>
            )}
          </Field>
        )}
      </fieldset>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="cursor-pointer rounded-sm text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={openForm}
        >
          <T>More options…</T>
        </button>
        <Button
          type="submit"
          size="sm"
          disabled={
            saving ||
            baseRefLoading ||
            (choice.preset === "once" ? !choice.runAt : !choice.timeOfDay)
          }
        >
          <T context="saves a scheduled task">Schedule</T>
        </Button>
      </div>
    </form>
  );
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

function Field(props: {
  readonly label: string;
  readonly htmlFor: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={props.htmlFor}>{props.label}</Label>
      {props.children}
    </div>
  );
}

/** The pictures on the schedule tiles. Drawn in `currentColor` so the theme colours them. */
function ScheduleArt({
  preset,
  ...props
}: SVGProps<SVGSVGElement> & { readonly preset: SchedulePreset }) {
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
      {preset === "daily" ? (
        // A sun coming up over the horizon.
        <>
          <path d="M23 40a14 14 0 0 1 28 0" />
          <path d="M8 40h58M20 48h34" />
          <path d="M37 12v6M17.5 20.5l4.2 4.2M56.5 20.5l-4.2 4.2M9 33h5M60 33h5" />
        </>
      ) : (
        // A calendar page; what is marked on it tells the three apart.
        <>
          <rect x="15" y="10" width="44" height="38" rx="5" />
          <path d="M15 21h44M27 6v8M47 6v8" />
          {preset === "once" ? (
            <circle cx="37" cy="34.5" r="5" fill="currentColor" stroke="none" />
          ) : preset === "weekdays" ? (
            <g fill="currentColor" stroke="none">
              {[22, 29.5, 37, 44.5, 52].map((x) => (
                <circle key={x} cx={x} cy="34.5" r="2.6" />
              ))}
            </g>
          ) : (
            <g fill="currentColor" stroke="none">
              {[29, 36, 43].map((y) => (
                <circle key={y} cx="27" cy={y} r="2.4" />
              ))}
              <rect x="34" y="27.5" width="18" height="3" rx="1.5" opacity={0.45} />
              <rect x="34" y="34.5" width="18" height="3" rx="1.5" opacity={0.45} />
              <rect x="34" y="41.5" width="18" height="3" rx="1.5" opacity={0.45} />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
