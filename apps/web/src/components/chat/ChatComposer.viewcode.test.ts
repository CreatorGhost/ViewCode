// @effect-diagnostics nodeBuiltinImport:off - a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// ViewCode's composer features are their own modules, reached only through call sites in
// upstream's ChatComposer.tsx, ComposerControlsBar.tsx and ComposerPrimaryActions.tsx. Rendering the composer needs
// the whole app, and a merge that takes upstream's copy of either file drops these call
// sites without a conflict or a type error, so this checks the wiring itself.
describe("ViewCode composer wiring", () => {
  // 66ad64dab
  it("explains a provider or project gate instead of reporting a disconnection", () => {
    const composer = read("ChatComposer.tsx");
    expect(composer).toContain("composerAvailabilityDisabledReason({");
    expect(composer).toContain("availabilityDisabledReason={availabilityDisabledReason}");
    expect(composer).not.toMatch(
      /isEnvironmentUnavailable=\{\s*environmentUnavailable !== null \|\|/,
    );
    expect(read("ComposerPrimaryActions.tsx")).toContain("availabilityDisabledReason !== null");
  });

  // 48cbb4797
  it("offers debug mode in the compact menu when the mode controls fold into it", () => {
    expect(read("ComposerControlsBar.tsx")).toContain(
      "debugMode: { on: props.debugMode, onChange: props.onDebugModeChange }",
    );
    expect(read("CompactComposerControlsMenu.tsx")).toContain("Debug mode");
  });

  // 708f0f5f3
  it("opens the context and limits card from the ring beside send", () => {
    expect(read("ChatComposer.tsx")).toContain("<ComposerUsageLimitsPopover");
  });

  it("lets the limits card move the thread to another account in one tap", () => {
    expect(read("ChatComposer.tsx")).toContain(
      "onProviderModelSelect(instanceId, selectedModel, { focusComposer: true })",
    );
  });

  // c888518d9
  it("dictates into the composer", () => {
    const composer = read("ChatComposer.tsx");
    expect(composer).toContain("<ComposerDictationButton");
    expect(composer).toContain("<ComposerDictationControls");
  });

  // e34009140
  it("keeps ViewCode's extras menu in the composer", () => {
    expect(read("ChatComposer.tsx")).toContain("<ComposerExtrasMenu");
  });

  // 2f806a52c, 9983299a2
  it("uses ViewCode's model and effort pill for a single-model composer", () => {
    expect(read("ComposerControlsBar.tsx")).toContain("<ComposerModelEffortPicker");
  });

  // 962f7be3b
  it("circles the composer's edge while the agent works", () => {
    expect(read("ChatComposer.tsx")).toContain("<ComposerSurface.LiveRing />");
  });

  // 0b7c5b234
  it("handles /goal, /debug and /default in the composer", () => {
    const composer = read("ChatComposer.tsx");
    expect(composer).toContain("parseThreadSlashCommand(promptRef.current)");
    expect(read("useComposerMenuItems.ts")).toContain('id: "slash:goal"');
  });

  // 1feead481
  it("puts a local file in as its path", () => {
    expect(read("ChatComposer.tsx")).toContain("localFileAttachmentPath({");
    expect(read("useComposerAttachmentIntake.ts")).toContain("resolveLocalAttachmentPath(");
    // A file too large to upload elsewhere is refused with the reason, not a bare size error.
    expect(read("ChatComposer.tsx")).toContain("oversizedFilePlace,");
  });

  it("offers the clock beside send that schedules what is typed", () => {
    const composer = read("ChatComposer.tsx");
    expect(composer).toContain("<ComposerScheduleButton");
    // Plain props only: ChatComposer is compiled by the React Compiler.
    expect(composer).toContain("prompt={prompt}");
    // It saves through the same command as the Settings form, never a second path.
    expect(read("ComposerScheduleButton.tsx")).toContain("serverEnvironment.upsertScheduledTask");
  });

  // a8d7dda46
  it("stops only this thread's agents from the stop button", () => {
    expect(read("ComposerPrimaryActions.tsx")).toContain("<AgentStopButton");
  });
});
