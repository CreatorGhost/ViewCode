// @effect-diagnostics nodeBuiltinImport:off - a read of this folder's own files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const read = (file: string) =>
  NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");

// Goal runs, side chats and the provider picker are ViewCode modules with their own tests.
// Users reach them only through call sites in upstream's ChatView (and the chat/ modules it was
// split into), CommandPalette, ChatHeader and MessagesTimeline, which need the whole app to render. A merge that takes upstream's copy
// of one of those files drops the entry point with no conflict and no type error.
describe("ViewCode chat entry points", () => {
  // d80c168cb
  it("runs a thread goal from the chat, the header and the palette", () => {
    const chatView = read("ChatView.tsx");
    expect(chatView).toContain("threadGoalRunState({");
    expect(chatView).toContain("sendThreadGoalRunMessage(");
    expect(read("chat/ChatHeader.tsx")).toContain("<ThreadGoalChip");
    expect(read("CommandPalette.tsx")).toContain("threadGoalRunState");
  });

  it("learns a project's review skill when one of its chats is opened, and lists it in settings", () => {
    expect(read("ChatView.tsx")).toContain("useAutoLearnReviewSkill(environmentId,");
    expect(read("settings/ProjectSettingsPanel.tsx")).toContain("<ProjectReviewSkillSettings />");
  });

  // 1afad9c67
  it("names a thread started by Run goal after its goal", () => {
    expect(read("chat/useComposerSend.ts")).toContain("threadGoalRunTitle({");
  });

  // 73417ff6e, 38ab96c3a
  it("opens side chats from the chat, the palette and a message", () => {
    expect(read("ChatView.tsx")).toContain("<SidechatHost");
    const palette = read("CommandPalette.tsx");
    expect(palette).toContain("openSideChat");
    expect(palette).toContain('title: "Ask in side chat"');
    const timeline = read("chat/MessagesTimeline.tsx");
    expect(timeline).toContain("useAskInSideChat(");
    // Upstream moved the user message row out of MessagesTimeline.
    expect(read("chat/TimelineUserMessageRow.tsx")).toContain("<ForkFromMessageButton");
  });

  // 439e17288
  it("brings the provider picker back when no AI tool is on", () => {
    expect(read("ChatView.tsx")).toContain("providerPickerPrompt={providerPickerPrompt}");
    expect(read("chat/ChatBannerLane.tsx")).toContain("<NoProviderPrompt");
  });
});

// Upstream reserves 96px of header padding for its fixed panel toggles. ViewCode draws
// the toggles in the header's actions while the panel is closed, so that reservation
// would be an empty band while the tabs truncate; only the docked panel puts a fixed
// control over the header.
describe("chat header right reserve", () => {
  it("is written away while the right panel is closed", () => {
    const chatView = read("ChatView.tsx");
    expect(chatView).toContain("toolbarControlCount={inlineRightPanelOwnsTitleBar ? 1 : 0}");
    expect(chatView).toContain("{!inlineRightPanelOwnsTitleBar ? panelToggleControls : null}");
  });

  it("is sized by the count the header receives", () => {
    expect(read("chat/ChatHeader.tsx")).toContain(
      "paddingRight: `calc(${toolbarControlCount} * 2.75rem)`",
    );
  });
});

// Upstream compacts a stale Claude thread before the next send unless the chip is switched to
// Full. ViewCode reverses it (user decision): the chip offers compaction, and a send keeps the
// full history until it is pressed. An upstream merge brings the default back without conflict.
describe("compaction before a send is opt-in", () => {
  it("keeps the full history unless the chip was pressed for the thread", () => {
    const chatView = read("ChatView.tsx");
    expect(chatView).toContain(
      "const keepFullHistory = !compactBeforeSendThreadKeys.has(routeThreadKey);",
    );
    expect(read("chat/useComposerSend.ts")).toContain("setKeepFullHistory(routeThreadKey, true);");
  });

  it("offers compaction on the chip in both states", () => {
    const actions = read("chat/ComposerPrimaryActions.tsx");
    expect(actions).not.toContain('{keepFullHistory ? "Full" : "Compact"}');
    expect(actions).toContain("Click to compact first");
  });
});

// Speak mode reads each finished turn of the open thread aloud. Its logic lives in
// speakMode.logic.ts with its own tests; it only runs through these call sites in upstream's
// ChatView and CommandPalette, which a merge can rewrite without a conflict.
describe("speak mode entry points", () => {
  it("speaks finished turns of the open thread and offers the header toggle", () => {
    const chatView = read("ChatView.tsx");
    expect(chatView).toContain("<ViewCodeSpeakModeAutoplay");
    expect(read("chat/viewcodeChatView.tsx")).toContain("useSpeakModeAutoplay({");
    expect(chatView).toContain("<SpeakModeMenu environmentId={environmentId} />");
  });

  it("offers Speak mode in the command palette", () => {
    const palette = read("CommandPalette.tsx");
    expect(palette).toContain('value: "action:speak-mode"');
    expect(palette).toContain("speakMode.setMode(mode)");
  });
});

// ViewCode softens state changes in the thread details panel; upstream's row rewrite dropped the
// wrappers without a conflict in the 0.1.16 merge.
describe("thread details motion", () => {
  it("blurs a pull request row's state icon, label and action into their new value", () => {
    const row = read("chat/ThreadDetailsPrRow.tsx");
    expect(row).toContain("swapKey={statePresentation?.label ?? pr?.state}");
    // Upstream 0.1.18 merged the heading and the label into one element.
    expect(row.match(/swapKey=\{text\}/g)).toHaveLength(1);
    expect(row).toContain("trailingAction.pending ? trailingAction.pendingLabel");
    expect(row).toMatch(/<BlurSwap\s+swapKey=\{\s+trailingAction\.pending/);
  });
});
