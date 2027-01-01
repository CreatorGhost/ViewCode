import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import {
  composerScheduleAttachmentCount,
  composerScheduleState,
  composerScheduleInput,
  composerScheduleTemplate,
  type ComposerScheduleChoice,
  type ComposerScheduleSource,
} from "./composerSchedule.logic";

const source: ComposerScheduleSource = {
  prompt: "  Check the build and fix what broke, then post a summary in the team channel  ",
  projectId: ProjectId.make("project"),
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  runtimeMode: "approval-required",
  worktree: false,
};
const choice: ComposerScheduleChoice = {
  preset: "daily",
  timeOfDay: "09:00",
  runAt: "2030-03-04T15:00",
  weekday: 3,
};
const options = { worktreeBaseRef: "main", sendThreadMode: true };

describe("composer schedule", () => {
  it("saves the composer's prompt, project, model and mode as a new-thread task", () => {
    expect(composerScheduleInput(source, choice, options)).toEqual({
      title: "Check the build and fix what broke, then…",
      prompt: source.prompt.trim(),
      enabled: true,
      schedule: { type: "fixed_time", timeOfDay: "09:00" },
      projectId: source.projectId,
      threadId: null,
      threadMode: "new_thread",
      workspaceStrategy: { type: "root" },
      modelSelection: source.modelSelection,
      runtimeMode: "approval-required",
      interactionMode: "default",
      creationSource: "web",
    });
  });

  it("maps each tile to its schedule", () => {
    const schedule = (preset: ComposerScheduleChoice["preset"]) =>
      composerScheduleInput(source, { ...choice, preset }, options)?.schedule;
    expect(schedule("weekdays")).toEqual({
      type: "fixed_time",
      timeOfDay: "09:00",
      weekdays: [1, 2, 3, 4, 5],
    });
    expect(schedule("weekly")).toEqual({ type: "fixed_time", timeOfDay: "09:00", weekdays: [3] });
    // Once is the user's local time, sent as an instant.
    expect(schedule("once")).toEqual({
      type: "once",
      runAt: new Date("2030-03-04T15:00").toISOString(),
    });
  });

  it("follows the composer's worktree choice and leaves thread modes to servers that have them", () => {
    const input = composerScheduleInput({ ...source, worktree: true }, choice, {
      worktreeBaseRef: "develop",
      sendThreadMode: false,
    });
    expect(input?.workspaceStrategy).toEqual({
      type: "worktree",
      baseRef: "develop",
      startFromOrigin: true,
    });
    expect(input).not.toHaveProperty("threadMode");
  });

  it("runs a started chat's task in the worktree that chat runs in", () => {
    const started = { ...source, worktreePath: "/repo/.worktrees/fix-build" };
    expect(composerScheduleInput(started, choice, options)?.workspaceStrategy).toEqual({
      type: "existing_worktree",
      worktreePath: "/repo/.worktrees/fix-build",
    });
    expect(composerScheduleTemplate(started, null)).toMatchObject({
      workspaceMode: "existing_worktree",
      existingWorktreePath: "/repo/.worktrees/fix-build",
    });
  });

  it("leaves the clock out while files are attached, since a task carries only text", () => {
    expect(composerScheduleState({ prompt: "Check the build", attachmentCount: 0 })).toBe("ready");
    expect(composerScheduleState({ prompt: "Check the build", attachmentCount: 1 })).toBe(
      "blocked",
    );
    expect(composerScheduleState({ prompt: "  ", attachmentCount: 0 })).toBe("hidden");
    expect(composerScheduleState({ prompt: "  ", attachmentCount: 1 })).toBe("hidden");
  });

  it("counts attached context, not only files, as something a task cannot carry", () => {
    const none = {
      images: [],
      files: [],
      terminalContexts: [],
      previewAnnotations: [],
      reviewComments: [],
      threadContexts: [],
      environmentContexts: [],
    };
    expect(composerScheduleAttachmentCount(none)).toBe(0);
    for (const key of Object.keys(none)) {
      expect(composerScheduleAttachmentCount({ ...none, [key]: [{}] })).toBe(1);
    }
  });

  it("saves nothing for a cleared time or an empty prompt", () => {
    expect(composerScheduleInput(source, { ...choice, timeOfDay: "" }, options)).toBeNull();
    expect(composerScheduleInput(source, { ...choice, preset: "once", runAt: "" }, options)).toBe(
      null,
    );
    expect(composerScheduleInput({ ...source, prompt: "  " }, choice, options)).toBeNull();
  });

  it("prefills the full form with the composer's state and the choice so far", () => {
    expect(composerScheduleTemplate(source, null)).toEqual({
      prompt: source.prompt.trim(),
      projectId: source.projectId,
      modelSelection: source.modelSelection,
      runtimeMode: "approval-required",
      workspaceMode: "root",
    });
    expect(
      composerScheduleTemplate({ ...source, worktree: true }, { ...choice, preset: "weekly" }),
    ).toMatchObject({
      workspaceMode: "worktree",
      scheduleMode: "fixed",
      timeOfDay: "09:00",
      weekdays: new Set([3]),
    });
  });
});
