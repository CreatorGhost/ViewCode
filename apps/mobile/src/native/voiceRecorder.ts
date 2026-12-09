import { AudioModule } from "expo-audio";
import { File } from "expo-file-system";

export function createVoiceRecorder(
  options: ConstructorParameters<typeof AudioModule.AudioRecorder>[0],
) {
  return new AudioModule.AudioRecorder(options);
}

export function deleteVoiceRecording(uri: string): void {
  new File(uri).delete();
}
