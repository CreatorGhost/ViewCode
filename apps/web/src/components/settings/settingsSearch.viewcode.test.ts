import { expect, it } from "vite-plus/test";

import { movedSettingsPath, searchSettings } from "./settingsSearch";

it("sends dictation and read aloud to Voice, where their only controls are", () => {
  for (const query of ["dictation", "read aloud", "speech model", "speak replies", "tts speed"]) {
    const found = searchSettings(query);
    expect(found.length, query).toBeGreaterThan(0);
    expect(found[0]?.to, query).toBe("/settings/voice");
    expect(
      found.filter((item) => item.to === "/settings/appearance").map((item) => item.id),
      query,
    ).toEqual([]);
  }
  expect(searchSettings("dictation").map((item) => item.id)).toContain("dictation");
  expect(searchSettings("read aloud").map((item) => item.id)).toEqual(
    expect.arrayContaining([
      "read-aloud-engine",
      "read-aloud-voice",
      "read-aloud-speed",
      "read-aloud-speak-mode",
    ]),
  );
  // Links saved while Appearance carried these sections still arrive.
  for (const anchor of [
    "appearance-read-aloud",
    "appearance-dictation",
    "read-aloud-speed",
    "dictation",
  ])
    expect(movedSettingsPath("/settings/appearance", anchor), anchor).toBe("/settings/voice");
});
