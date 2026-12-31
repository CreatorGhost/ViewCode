import { msg } from "gt-react";

import type { SettingsSearchItem } from "./settingsSearch";

export const VIEWCODE_SETTINGS_SEARCH_ITEMS = [
  {
    id: "window-transparency",
    title: msg("Window transparency"),
    to: "/settings/appearance",
    searchTerms: [msg("see-through translucent vibrancy mica blur desktop background")],
    desktopOnly: true,
  },
  {
    id: "chat-density",
    title: msg("Chat density"),
    to: "/settings/appearance",
    searchTerms: [msg("compact comfortable spacing transcript messages rows gap")],
  },
  {
    id: "collapse-finished-turns",
    title: msg("Collapse finished turns"),
    to: "/settings/appearance",
    searchTerms: [msg("fold tool calls commands work summary worked for transcript")],
  },
  {
    id: "project-color-tint",
    title: msg("Colour the app with the active project"),
    to: "/settings/appearance",
    searchTerms: [msg("project color colour tint sidebar accent")],
  },
  {
    id: "composer-glow",
    title: msg("Composer glow"),
    to: "/settings/appearance",
    searchTerms: [msg("glow halo composer running working light accent")],
  },
  {
    id: "header-actions",
    title: msg("Actions and Git in the top bar"),
    to: "/settings/appearance",
    searchTerms: [msg("add action scripts commit push pull request header toolbar buttons hide")],
  },
  {
    id: "read-aloud-engine",
    title: msg("Read aloud engine"),
    to: "/settings/voice",
    searchTerms: [
      msg(
        "speak speech text to speech tts natural voice kokoro download model offline remove system",
      ),
    ],
  },
  {
    id: "read-aloud-voice",
    title: msg("Read aloud voice"),
    to: "/settings/voice",
    searchTerms: [msg("speak speech text to speech tts listen voices system preview")],
  },
  {
    id: "read-aloud-speed",
    title: msg("Read aloud speed"),
    to: "/settings/voice",
    searchTerms: [msg("speak speech text to speech tts rate fast slow")],
  },
  {
    id: "read-aloud-speak-mode",
    title: msg("Speak replies"),
    to: "/settings/voice",
    searchTerms: [
      msg("speak mode read aloud automatically summary full reply turn finishes voice tts"),
    ],
  },
  {
    id: "dictation",
    title: msg("Dictation"),
    to: "/settings/voice",
    targetId: "voice-transcription-destination",
    searchTerms: [
      msg(
        "dictate voice input speech to text microphone mic transcribe moonshine download model offline remove",
      ),
    ],
  },
  {
    id: "resume-after-usage-limit",
    title: msg("Resume automatically after usage limits reset"),
    to: "/settings/general",
    scope: "environment-defaults",
    searchTerms: [
      msg("quota rate limit five hour 5-hour weekly continue resume reset away claude codex"),
    ],
  },
  {
    id: "switch-account-near-usage-limit",
    title: msg("Switch accounts near the usage limit"),
    to: "/settings/general",
    scope: "environment-defaults",
    searchTerms: [
      msg("multiple accounts claude swap rotate quota rate limit threshold five hour weekly codex"),
    ],
  },
  {
    id: "keep-awake-for-usage-resume",
    title: msg("Keep the computer awake until then"),
    to: "/settings/general",
    scope: "environment-defaults",
    searchTerms: [msg("sleep suspend power usage limit resume desktop lid")],
  },
  {
    id: "claude-keychain-usage",
    title: msg("Claude account usage"),
    to: "/settings/providers",
    searchTerms: [msg("claude macOS keychain banked resets reset credits login permission")],
    providerSettingsOnly: true,
    macProviderSettingsOnly: true,
  },
  {
    id: "computer-use",
    title: msg("Let the agent use this computer"),
    to: "/settings/devices",
    // The section heading, so a jump lands on the title above the tiles.
    targetId: "computer",
    searchTerms: [
      msg(
        "computer use control my computer agent see look click type operate apps screen screenshot accessibility desktop mouse keyboard observe approval",
      ),
    ],
  },
  {
    id: "computer-use-approvals",
    title: msg("Ask before computer input"),
    to: "/settings/devices",
    searchTerms: [
      msg("computer use approval ask permission risky never thread full access click type confirm"),
    ],
  },
  {
    id: "computer-use-screen",
    title: msg("Show on screen"),
    to: "/settings/devices",
    searchTerms: [
      msg("computer use show on screen background front focus raise window ask once per task"),
    ],
  },
  {
    id: "computer-use-activity",
    title: msg("Recent actions"),
    to: "/settings/devices",
    environmentOnly: true,
    searchTerms: [msg("computer use recent actions history log activity agent clicks")],
  },
  {
    id: "computer-use-getting-started",
    title: msg("Getting started"),
    to: "/settings/devices",
    searchTerms: [
      msg(
        "computer use getting started setup guide how accessibility screen recording permission macos",
      ),
    ],
  },
  {
    id: "bitbucket-credentials",
    title: msg("Bitbucket credentials"),
    to: "/settings/source-control",
    searchTerms: [msg("bitbucket atlassian access token api token email credentials sign in")],
    environmentOnly: true,
    scope: "environment-defaults",
  },
] as const satisfies ReadonlyArray<SettingsSearchItem>;
