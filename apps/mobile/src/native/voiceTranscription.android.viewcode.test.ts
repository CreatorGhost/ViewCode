import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  checkAvailability: vi.fn<() => Promise<boolean>>(),
  prepare: vi.fn(async () => ({ locale: "en-US", mode: 0 })),
  deleteFile: vi.fn(),
  LiveVoiceRecorder: class {
    readonly uri = "file:///live.pcm";
  },
  AudioRecorder: class {
    readonly uri = "file:///recording.m4a";
  },
}));

vi.mock("react-native", () => ({ Platform: { OS: "android", Version: 34 } }));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    checkAvailability: mocks.checkAvailability,
    prepare: mocks.prepare,
    transcribe: vi.fn(),
    cancel: vi.fn(async () => {}),
    startLive: vi.fn(),
    LiveVoiceRecorder: mocks.LiveVoiceRecorder,
  }),
}));
vi.mock("expo-audio", () => ({ AudioModule: { AudioRecorder: mocks.AudioRecorder } }));
vi.mock("expo-file-system", () => ({
  File: class {
    constructor(readonly uri: string) {}
    delete() {
      mocks.deleteFile(this.uri);
    }
  },
}));
vi.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: { isRecognitionAvailable: () => true },
}));

import { AndroidSpeechRecorder } from "./androidSpeechRecorder";
import { createVoiceRecorder, deleteVoiceRecording } from "./voiceRecorder.android";
import { getLocalVoiceTranscriber } from "./voiceTranscription.android";

const signal = new AbortController().signal;

beforeEach(() => vi.clearAllMocks());

// ViewCode guard: the upstream merge dropped Android's SpeechRecognizer, leaving dictation only
// on the few phones with Google's on-device model.
it("falls back to Android's SpeechRecognizer where Google's on-device model is missing", async () => {
  mocks.checkAvailability.mockResolvedValue(false);
  const transcriber = await getLocalVoiceTranscriber();
  expect(transcriber).not.toBeNull();
  const prepared = await transcriber?.prepare({ signal });
  expect(prepared?.start).toBeUndefined();
  expect(mocks.prepare).not.toHaveBeenCalled();

  const recorder = createVoiceRecorder({});
  expect(recorder).toBeInstanceOf(AndroidSpeechRecorder);
  await recorder.prepareToRecordAsync();
  deleteVoiceRecording(recorder.uri ?? "");
  expect(mocks.deleteFile).not.toHaveBeenCalled();
});

it("keeps Google's on-device model where the phone has it", async () => {
  mocks.checkAvailability.mockResolvedValue(true);
  const prepared = await (await getLocalVoiceTranscriber())?.prepare({ signal });
  expect(prepared?.start).toBeDefined();
  expect(createVoiceRecorder({})).toBeInstanceOf(mocks.LiveVoiceRecorder);
  deleteVoiceRecording("file:///live.pcm");
  expect(mocks.deleteFile).toHaveBeenCalledWith("file:///live.pcm");
});
