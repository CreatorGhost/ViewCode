import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { type RefObject, useEffect } from "react";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useStableCallback } from "../../hooks/useStableCallback";
import { resolveShortcutCommand, type ShortcutMatchContext } from "../../keybindings";
import { dictationInsertion, dictationIsActive } from "../../lib/dictation.logic";
import { isDictationSupported } from "../../lib/dictationCapture";
import {
  cancelDictation,
  confirmDictation,
  dictationHeldByAnother,
  toggleDictation,
  useDictationStore,
} from "../../lib/dictationSession";
import { msg } from "gt-react";
import { m } from "~/i18n/messages";
import { toastManager } from "../ui/toast";
import { useComposerDictation } from "./ComposerDictation";

/**
 * ViewCode's local-model dictation for one composer (see "Dictation" in
 * docs/internals/viewcode.md). It sits beside upstream's environment voice input:
 * this one runs Moonshine in the browser and is toggled by `composer.dictate`.
 */
export function useViewCodeComposerDictation(input: {
  /** The draft that owns the dictation; a change cancels it. */
  readonly ownerKey: string;
  readonly enabled: boolean;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly getShortcutContext: (eventTarget: EventTarget | null) => ShortcutMatchContext;
  /** A background composer listens on its own form, not the window. */
  readonly shortcutTargetRef: RefObject<HTMLElement | null> | null;
  readonly readPrompt: () => string;
  readonly readCursor: () => number;
  readonly insertText: (text: string) => boolean;
  readonly focusComposer: () => void;
}) {
  const { ownerKey } = input;
  const { state, transcript } = useComposerDictation(ownerKey);
  const active = dictationIsActive(state);
  const available = input.enabled && isDictationSupported();
  // One dictation runs app-wide: Show and tell or another composer may hold the microphone.
  const busyElsewhere = useDictationStore((store) => dictationHeldByAnother(store, ownerKey));

  const commit = useStableCallback((text: string) => {
    const insertion = dictationInsertion(input.readPrompt(), input.readCursor(), text);
    if (insertion.length > 0 && input.insertText(insertion)) return;
    toastManager.add({
      type: "error",
      title: m(msg("Couldn't add the dictated text to this prompt")),
      description: text,
    });
  });
  const toggle = useStableCallback(() => {
    if (!available && !active) return;
    toggleDictation(ownerKey, commit);
  });
  const confirm = useStableCallback(() => confirmDictation(ownerKey));
  const cancel = useStableCallback(() => {
    cancelDictation(ownerKey);
    input.focusComposer();
  });
  // A composer that changes drafts or unmounts discards its dictation.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the app-wide dictation session this composer owns
  useEffect(() => () => cancelDictation(ownerKey), [ownerKey]);

  const { keybindings, getShortcutContext, shortcutTargetRef } = input;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a keydown listener for the dictation shortcut
  useEffect(() => {
    const target: EventTarget | null = shortcutTargetRef ? shortcutTargetRef.current : window;
    if (!target) return;
    const handler = (event: Event) => {
      if (!(event instanceof KeyboardEvent)) return;
      const command = resolveShortcutCommand(event, keybindings, {
        matchCommand: (candidate) => candidate === "composer.dictate",
        readContext: () => getShortcutContext(event.target),
      });
      if (command !== "composer.dictate") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || isCommandPaletteOpen()) return;
      toggle();
    };
    target.addEventListener("keydown", handler, true);
    return () => target.removeEventListener("keydown", handler, true);
  }, [getShortcutContext, keybindings, shortcutTargetRef, toggle]);

  return { state, transcript, active, available, busyElsewhere, toggle, confirm, cancel };
}
