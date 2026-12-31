import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { MicIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  cancelDictation,
  confirmDictation,
  startDictation,
  useDictationStore,
} from "~/lib/dictationSession";
import { useEnvironmentSpeechInput } from "../../speech/useEnvironmentSpeechInput";
import { ComposerSpeechControls } from "../chat/ComposerSpeechButton";
import { VoiceInputSetup } from "../chat/VoiceInputSetup";
import { VoiceTryIt } from "./VoiceTiles";

const TRY_OWNER = "settings:voice-try";

function Heard({ text, pending }: { text: string | null; pending?: string | undefined }) {
  const gt = useGT();
  return (
    <p role="status" aria-label={gt`What it heard`} className="break-words empty:hidden">
      {text}
      {pending ? <span className="text-muted-foreground">{pending}</span> : null}
    </p>
  );
}

/** Try it for ViewCode's built-in dictation: say something, press again, read what it heard. */
export function BuiltInDictationTry() {
  const gt = useGT();
  const mine = useDictationStore((store) => store.ownerKey === TRY_OWNER);
  const state = useDictationStore((store) => store.state);
  const transcript = useDictationStore((store) => store.transcript);
  const [heard, setHeard] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the app-wide dictation session when settings close
  useEffect(() => () => cancelDictation(TRY_OWNER), []);
  const busyElsewhere = !mine && state.phase !== "idle" && state.phase !== "error";
  const active = mine && state.phase !== "idle" && state.phase !== "error";
  return (
    <VoiceTryIt
      label={gt`Try it`}
      activeLabel={
        state.phase === "listening" ? gt({ context: "stop recording" })`Stop` : gt`Cancel`
      }
      active={active}
      disabled={busyElsewhere}
      icon={<MicIcon />}
      onPress={() => {
        if (!active) {
          setHeard(null);
          startDictation(TRY_OWNER, setHeard);
        } else if (state.phase === "listening") confirmDictation(TRY_OWNER);
        else cancelDictation(TRY_OWNER);
      }}
    >
      {mine && state.phase === "error" ? (
        <p role="alert" className="text-xs text-destructive">
          {state.message}
        </p>
      ) : active ? (
        <Heard
          text={transcript}
          pending={
            transcript
              ? undefined
              : state.phase === "listening"
                ? gt`Say a sentence…`
                : gt`Getting ready…`
          }
        />
      ) : (
        <Heard text={heard === "" ? gt`No speech recognized. Try again.` : heard} />
      )}
    </VoiceTryIt>
  );
}

/** Try it for voice input sent to an environment, Apple Speech or an online service. */
export function EnvironmentDictationTry(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly projectName: string | null;
}) {
  const gt = useGT();
  const [heard, setHeard] = useState<string | null>(null);
  const draft = useRef("");
  const speech = useEnvironmentSpeechInput({
    environmentId: props.environmentId,
    projectId: props.projectId,
    projectName: props.projectName,
    ownerKey: TRY_OWNER,
    cleanup: false,
    offerSetup: false,
    readDraft: () => ({
      text: draft.current,
      selection: { start: draft.current.length, end: draft.current.length },
    }),
    commitDraft: (text) => {
      draft.current = text;
      setHeard(text);
    },
  });
  const idle = speech.state.phase === "idle";
  return (
    <>
      <VoiceTryIt
        label={gt`Try it`}
        activeLabel={gt`Try it`}
        active={false}
        disabled={!idle || !speech.available || speech.destinationDisconnected === true}
        icon={<MicIcon />}
        onPress={() => {
          draft.current = "";
          setHeard(null);
          void speech.start();
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {idle ? null : (
            <ComposerSpeechControls
              state={speech.state}
              onStart={() => void speech.start()}
              onStop={() => void speech.stop()}
              onCancel={() => speech.cancel()}
              onSkipPostProcessing={() => speech.skipPostProcessing()}
            />
          )}
          {speech.preview ? (
            <Heard text={speech.preview.committed} pending={speech.preview.tentative} />
          ) : (
            <Heard text={heard === "" ? gt`No speech recognized. Try again.` : heard} />
          )}
        </div>
      </VoiceTryIt>
      <VoiceInputSetup
        environmentId={speech.transcriptionEnvironmentId}
        open={speech.setup.open}
        step={speech.setup.step}
        status={speech.status}
        model={speech.setup.model}
        language={speech.setup.language}
        downloading={speech.setup.downloading}
        error={speech.setup.error}
        onOpenChange={speech.setup.setOpen}
        onRetryCatalog={speech.setup.retryCatalog}
        onDownload={() => void speech.setup.download()}
        onCancelDownload={() => void speech.setup.cancelDownload()}
        onStartRecording={() => void speech.setup.startRecording()}
      />
    </>
  );
}
