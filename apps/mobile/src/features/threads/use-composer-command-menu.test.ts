import { describe, expect, it, vi } from "vite-plus/test";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import {
  buildComposerSlashCommandItems,
  resolveComposerCommandSelection,
} from "./use-composer-command-menu";

vi.mock("react-native", () => ({ Alert: { alert: vi.fn() } }));

vi.mock("../../state/queries", () => ({
  useComposerPathSearch: () => ({ entries: [], isPending: false }),
  useComposerPullRequestSearch: () => ({ entries: [], isPending: false, error: null }),
}));
vi.mock("../../state/use-composer-drafts", () => ({
  getComposerDraftSnapshot: vi.fn(),
  setComposerDraftContext: vi.fn(),
}));
vi.mock("../../lib/uuid", () => ({ uuidv4: () => "context-id" }));
vi.mock("../../state/server", () => ({
  serverEnvironment: { refreshProviders: Symbol("refreshProviders") },
}));
vi.mock("../../state/use-atom-command", () => ({
  useAtomCommand: () => vi.fn(),
}));

describe("mobile slash commands", () => {
  const antigravity = {
    driver: ProviderDriverKind.make("antigravity"),
    showInteractionModeToggle: false,
    slashCommands: [{ name: "plan", description: "Plan with Antigravity" }],
  };

  it.each([false, true])(
    "keeps native /plan with legacy mode enabled=%s",
    (allowInteractionMode) => {
      const items = buildComposerSlashCommandItems({
        query: "pl",
        atMessageStart: true,
        hasThread: true,
        allowInteractionMode,
        selectedProviderStatus: antigravity,
      });

      expect(items).toHaveLength(1);
      expect(items[0]?.type).toBe("provider-slash-command");
      const item = items[0];
      if (!item) throw new Error("Expected the native plan command");
      expect(
        resolveComposerCommandSelection({
          draftMessage: "/pl",
          trigger: { rangeStart: 0, rangeEnd: 3 },
          item,
          allowInteractionMode,
        }),
      ).toEqual({ text: "/plan ", cursor: 6, interactionMode: null });
    },
  );

  // ViewCode: the phone offered no /fork; a provider's own, sent as a prompt, forked nothing.
  it("offers its own /fork at the start of a message in place of a provider's", () => {
    const provider = {
      driver: ProviderDriverKind.make("codex"),
      showInteractionModeToggle: false,
      slashCommands: [{ name: "fork", description: "Provider fork" }],
    };
    const items = (offersFork: boolean, atMessageStart = true) =>
      buildComposerSlashCommandItems({
        query: "fo",
        atMessageStart,
        hasThread: true,
        allowInteractionMode: false,
        offersFork,
        selectedProviderStatus: provider,
      }).map((item) => `${item.type} ${item.description}`);
    expect(items(true)).toEqual(["slash-command Fork from the last response"]);
    expect(items(true, false)).toEqual([]);
    expect(items(false)).toEqual(["provider-slash-command Provider fork"]);
  });

  it("offers ViewCode's /goal and /debug over a provider's own, and applies /debug and /default", () => {
    const claude = {
      driver: ProviderDriverKind.make("claudeAgent"),
      slashCommands: [
        { name: "goal", description: "Claude's own goal" },
        { name: "debug", description: "Claude's own debug" },
      ],
    };
    const items = buildComposerSlashCommandItems({
      query: "",
      atMessageStart: true,
      hasThread: true,
      allowInteractionMode: false,
      offersThreadCommands: true,
      selectedProviderStatus: claude,
    });
    expect(items.map((item) => `${item.type}:${item.label}`)).toEqual([
      "slash-command:/model",
      "slash-command:/default",
      "slash-command:/goal",
      "slash-command:/debug",
    ]);
    const pick = (label: string) => {
      const item = items.find((candidate) => candidate.label === label);
      if (!item) throw new Error(`Expected ${label}`);
      return resolveComposerCommandSelection({
        draftMessage: label,
        trigger: { rangeStart: 0, rangeEnd: label.length },
        item,
        allowInteractionMode: true,
        offersThreadCommands: true,
      });
    };
    expect(pick("/debug")).toEqual({
      text: "",
      cursor: 0,
      interactionMode: null,
      threadCommand: "debug",
    });
    expect(pick("/default")).toEqual({
      text: "",
      cursor: 0,
      interactionMode: "default",
      threadCommand: "default",
    });
    // The objective follows /goal, so picking it only starts the command.
    expect(pick("/goal")).toEqual({ text: "/goal ", cursor: 6, interactionMode: null });
  });

  it("does not offer a native command inside the message", () => {
    expect(
      buildComposerSlashCommandItems({
        query: "plan",
        atMessageStart: false,
        hasThread: false,
        allowInteractionMode: true,
        selectedProviderStatus: antigravity,
      }),
    ).toEqual([]);
  });

  it("still applies the T3 plan command for supported providers", () => {
    const items = buildComposerSlashCommandItems({
      query: "plan",
      atMessageStart: true,
      hasThread: true,
      allowInteractionMode: true,
      selectedProviderStatus: {
        driver: ProviderDriverKind.make("codex"),
        slashCommands: [],
      },
    });
    const item = items[0];
    if (!item) throw new Error("Expected the T3 plan command");
    expect(
      resolveComposerCommandSelection({
        draftMessage: "/plan",
        trigger: { rangeStart: 0, rangeEnd: 5 },
        item,
        allowInteractionMode: true,
      }),
    ).toEqual({ text: "", cursor: 0, interactionMode: "plan" });

    // A provider switch can invalidate an open menu before a tap arrives.
    expect(
      resolveComposerCommandSelection({
        draftMessage: "/plan",
        trigger: { rangeStart: 0, rangeEnd: 5 },
        item,
        allowInteractionMode: false,
      }),
    ).toEqual({ text: "/plan ", cursor: 6, interactionMode: null });
  });
});
