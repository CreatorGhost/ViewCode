// oxlint-disable effecttsgo/node-builtin-import -- a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_DRAFT,
  draftUsesMoreFields,
  schedulePresetDraft,
  schedulePresetOf,
  scheduledTaskTitleFromPrompt,
} from "./scheduledTasksSettings.logic";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// ViewCode folds upstream's scheduled task form: prompt, schedule and project stay in view, the
// rest sits under More. A merge that takes upstream's form drops the fold without a conflict.
describe("ViewCode scheduled task form", () => {
  it("keeps the fold, the generated name and the outside request wired into the form", () => {
    const form = read("ScheduledTasksSettings.tsx");
    expect(form).toContain("<Collapsible open={moreOpen} onOpenChange={setMoreToggled}>");
    expect(form).toContain("title: draft.title.trim() || generatedTitle");
    expect(form).toContain("useScheduledTaskCreateRequest((state) => state.request)");
    expect(read("../CommandPalette.tsx")).toContain('value: "action:schedule-task"');
  });

  it("reads a schedule as the preset the form and the composer's clock both name", () => {
    const fixed = (days: number[]) =>
      schedulePresetOf({ scheduleMode: "fixed", weekdays: new Set(days) });
    expect(fixed([])).toBe("daily");
    expect(fixed([0, 1, 2, 3, 4, 5, 6])).toBe("daily");
    expect(fixed([1, 2, 3, 4, 5])).toBe("weekdays");
    expect(fixed([1, 3])).toBe("weekly");
    expect(fixed([0, 1, 2, 3, 4])).toBe("weekly");
    expect(schedulePresetOf({ ...EMPTY_DRAFT, scheduleMode: "once" })).toBe("once");
    expect(schedulePresetOf({ ...EMPTY_DRAFT, scheduleMode: "webhook" })).toBeNull();
  });

  it("sets a preset's days, keeping a custom week and a run time already picked", () => {
    // 2030-03-06 is a Wednesday.
    const now = new Date(2030, 2, 6, 10, 20).getTime();
    expect(schedulePresetDraft(EMPTY_DRAFT, "weekly", now).weekdays).toEqual(new Set([3]));
    const custom = { ...EMPTY_DRAFT, weekdays: new Set([2, 4]) };
    expect(schedulePresetDraft(custom, "weekly", now).weekdays).toEqual(new Set([2, 4]));
    expect(schedulePresetDraft(custom, "daily", now).weekdays.size).toBe(7);
    const once = schedulePresetDraft(EMPTY_DRAFT, "once", now);
    expect(once).toMatchObject({ scheduleMode: "once", runAt: "2030-03-06T11:00" });
    expect(
      schedulePresetDraft({ ...EMPTY_DRAFT, ...once, runAt: "2031-01-01T08:00" }, "once", now),
    ).toMatchObject({ runAt: "2031-01-01T08:00" });
  });

  it("names a task from the first words of its prompt", () => {
    expect(scheduledTaskTitleFromPrompt("  Triage new issues ")).toBe("Triage new issues");
    expect(
      scheduledTaskTitleFromPrompt("Update outdated dependencies and open a PR if tests pass."),
    ).toBe("Update outdated dependencies and open a PR if…");
    expect(scheduledTaskTitleFromPrompt(`https://example.com/${"a".repeat(80)}`)).toHaveLength(49);
    expect(scheduledTaskTitleFromPrompt("")).toBe("");
  });

  it("opens More only for a task that uses what it hides", () => {
    const model = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
    const plain = {
      ...EMPTY_DRAFT,
      prompt: "Triage new issues",
      title: "Triage new issues",
      baseRef: "main",
      modelSelection: model,
    };
    const uses = (patch: Partial<typeof plain>) =>
      draftUsesMoreFields({ ...plain, ...patch }, { model });
    expect(uses({})).toBe(false);
    expect(uses({ scheduleMode: "once" })).toBe(false);
    for (const patch of [
      { title: "Morning triage" },
      { scheduleMode: "interval" },
      { scheduleMode: "webhook" },
      { enabled: false },
      { threadMode: "continue" },
      { workspaceMode: "root" },
      { gateScript: "test -n x" },
      { modelSelection: { ...model, model: "gpt-5.5" } },
    ] as const) {
      expect(uses(patch), JSON.stringify(patch)).toBe(true);
    }
  });
});
