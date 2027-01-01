import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useEffect, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { DICTATION_IDLE, type DictationState, dictationInsertion } from "~/lib/dictation.logic";
import { isDictationSupported } from "~/lib/dictationCapture";
import {
  cancelDictation,
  confirmDictation,
  dictationHeldByAnother,
  startDictation,
  subscribeDictationLevels,
  useDictationStore,
} from "~/lib/dictationSession";

/** Built-in dictation is the microphone in use while it is on, as in Settings → Voice. */
export function builtInDictationChosen(settings: { readonly dictationEnabled: boolean }): boolean {
  return settings.dictationEnabled && isDictationSupported();
}

const IDLE: VoiceInputState = { phase: "idle", error: null, errorAction: null };

/**
 * Built-in dictation in the terms the annotation editor draws for voice input. Hearing nothing
 * is not an error here: pointing without a word still attaches, so it reads as busy until the
 * session is released.
 */
function builtInVoiceInput(state: DictationState): {
  readonly state: VoiceInputState;
  readonly progress: { readonly downloaded: number; readonly total: number } | null;
} {
  switch (state.phase) {
    case "idle":
      return { state: IDLE, progress: null };
    case "preparing":
      return { state: { ...IDLE, phase: "preparing" }, progress: null };
    case "downloading":
      return {
        state: { ...IDLE, phase: "preparing" },
        progress: { downloaded: state.downloadedBytes, total: state.totalBytes ?? 0 },
      };
    case "listening":
      return { state: { ...IDLE, phase: "recording" }, progress: null };
    case "finishing":
      return { state: { ...IDLE, phase: "transcribing" }, progress: null };
    case "error":
      return state.reason === "no-speech"
        ? { state: { ...IDLE, phase: "transcribing" }, progress: null }
        : { state: { phase: "error", error: state.message, errorAction: "retry" }, progress: null };
  }
}

/**
 * ViewCode's built-in dictation (see "Dictation" in docs/internals/viewcode.md) behind the
 * contract `PreviewAnnotationSpeech` mirrors into the preview guest. The engine is app-wide and
 * keyed by owner, so it runs here without a composer; the composer's own microphone is untouched.
 */
export function useBuiltInAnnotationSpeech(input: {
  readonly ownerKey: string;
  readonly enabled: boolean;
  readonly readDraft: () => { text: string; cursor: number; selectionEnd: number };
  readonly commitDraft: (text: string, cursor: number) => void;
}) {
  const { ownerKey } = input;
  const dictation = useDictationStore((store) =>
    store.ownerKey === ownerKey ? store.state : DICTATION_IDLE,
  );
  const transcript = useDictationStore((store) =>
    store.ownerKey === ownerKey ? store.transcript : "",
  );
  // One dictation runs app-wide; a composer that is dictating keeps the microphone.
  const busyElsewhere = useDictationStore((store) => dictationHeldByAnother(store, ownerKey));
  const { state, progress } = builtInVoiceInput(dictation);
  const recording = state.phase === "recording";
  const [level, setLevel] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the microphone level is an external stream the guest's bars mirror
  useEffect(() => (recording ? subscribeDictationLevels(setLevel) : undefined), [recording]);

  const commit = useStableCallback((heard: string) => {
    const draft = input.readDraft();
    const insertion = dictationInsertion(draft.text, draft.cursor, heard);
    input.commitDraft(
      draft.text.slice(0, draft.cursor) + insertion + draft.text.slice(draft.selectionEnd),
      draft.cursor + insertion.length,
    );
  });
  const silent = dictation.phase === "error" && dictation.reason === "no-speech";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the app-wide session that ended without speech and hands the draft back unchanged
  useEffect(() => {
    if (!silent) return;
    cancelDictation(ownerKey);
    commit("");
  }, [silent, ownerKey, commit]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the app-wide dictation session this annotation owns
  useEffect(() => () => cancelDictation(ownerKey), [ownerKey]);

  return {
    available: input.enabled && !busyElsewhere,
    /** Another composer is dictating, which is why this one is not available. */
    busyElsewhere: input.enabled && busyElsewhere,
    state,
    progress,
    preview: recording ? { committed: transcript, tentative: "" } : null,
    level: recording ? level : 0,
    blocksSubmission: state.phase !== "idle" && state.phase !== "error",
    // The transcript lands at the caret the comment has when it arrives, so typing stays open.
    freezesEditor: state.phase === "transcribing",
    start: useStableCallback(() => {
      if (input.enabled) startDictation(ownerKey, commit);
    }),
    stop: useStableCallback(() => confirmDictation(ownerKey)),
    cancel: useStableCallback(() => cancelDictation(ownerKey)),
    skipPostProcessing: NOOP,
  };
}

const NOOP = () => {};
