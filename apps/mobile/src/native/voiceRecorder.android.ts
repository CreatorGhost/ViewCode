import { AudioModule } from "expo-audio";
import { File } from "expo-file-system";

import {
  AndroidSpeechRecorder,
  forgetAndroidSpeechTranscript,
  isAndroidSpeechUri,
} from "./androidSpeechRecorder";
import { createLiveVoiceRecorder, usesAndroidSpeechFallback } from "./voiceTranscription.android";

export function createVoiceRecorder(
  options: ConstructorParameters<typeof AudioModule.AudioRecorder>[0],
) {
  if (usesAndroidSpeechFallback()) return new AndroidSpeechRecorder();
  return createLiveVoiceRecorder() ?? new AudioModule.AudioRecorder(options);
}

/** ViewCode: the speech fallback's "recording" is a transcript in memory, not a file. */
export function deleteVoiceRecording(uri: string): void {
  if (isAndroidSpeechUri(uri)) forgetAndroidSpeechTranscript(uri);
  else new File(uri).delete();
}
