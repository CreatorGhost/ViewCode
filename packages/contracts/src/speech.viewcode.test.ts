import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  CloudSpeechSynthesisProvider,
  READ_ALOUD_LABELS,
  ReadAloudSettings,
  SpeechSynthesisProvider,
} from "./readAloud.ts";
import {
  CloudSpeechCredentials,
  ServerSettings,
  ServerSettingsPatch,
  VoiceTranscriptionDestination,
} from "./settings.ts";
import { CLOUD_SPEECH_LABELS, CloudSpeechKeys, CloudSpeechProvider } from "./speech.ts";

const decodeSettings = Schema.decodeUnknownSync(ServerSettings);
const decodePatch = Schema.decodeUnknownSync(ServerSettingsPatch);
const decodeDestination = Schema.decodeUnknownSync(VoiceTranscriptionDestination);
const decodeCredentials = Schema.decodeUnknownSync(CloudSpeechCredentials);
const decodeKeys = Schema.decodeUnknownSync(CloudSpeechKeys);
const decodeProvider = Schema.decodeUnknownSync(CloudSpeechProvider);
const decodeReadAloudProvider = Schema.decodeUnknownSync(ReadAloudSettings.fields.provider);
const isSynthesisProvider = Schema.is(SpeechSynthesisProvider);

// ViewCode adds Deepgram as a dictation provider. It transcribes only: it must never be offered
// as a read-aloud voice, and settings written before it existed must keep decoding.
describe("Deepgram speech-to-text", () => {
  it("is a dictation provider with its own saved key", () => {
    expect(CloudSpeechProvider.literals).toContain("deepgram");
    expect(CLOUD_SPEECH_LABELS.deepgram).toBe("Deepgram");
    expect(decodeSettings({}).cloudSpeechCredentials.deepgram).toBe("");
    const reference = { provider: "work", reference: "op://Work/Deepgram/key" };
    expect(decodePatch({ cloudSpeechCredentials: { deepgram: reference } })).toEqual({
      cloudSpeechCredentials: { deepgram: reference },
    });
    expect(
      decodeDestination({ kind: "cloud", environmentId: "environment-1", provider: "deepgram" }),
    ).toMatchObject({ provider: "deepgram" });
  });

  it("reads settings and key lists written before it existed", () => {
    expect(decodeCredentials({ openai: "saved", xai: "", openrouter: "" })).toMatchObject({
      openai: "saved",
      elevenlabs: "",
      deepgram: "",
    });
    expect(decodeKeys({ openai: true, xai: false }).deepgram).toBe(undefined);
  });

  // An older client meets `deepgram` the way this build meets a provider it has not heard of.
  it("lets a build that does not know a provider still read the settings", () => {
    expect(decodeCredentials({ deepgram: "saved", later: "saved" })).toEqual({
      openai: "",
      xai: "",
      openrouter: "",
      elevenlabs: "",
      deepgram: "saved",
    });
    expect(decodeKeys({ openai: true, xai: false, later: true })).toEqual({
      openai: true,
      xai: false,
    });
    expect(() => decodeProvider("later")).toThrow();
  });

  it("is never a read-aloud provider", () => {
    expect(CloudSpeechSynthesisProvider.literals).not.toContain("deepgram");
    expect(Object.keys(READ_ALOUD_LABELS)).not.toContain("deepgram");
    expect(isSynthesisProvider("deepgram")).toBe(false);
    expect(() => decodeReadAloudProvider("deepgram")).toThrow();
  });
});
