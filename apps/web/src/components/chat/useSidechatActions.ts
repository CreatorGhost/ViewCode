import { orchestrationEnvironment } from "../../state/orchestration";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { useNavigate } from "@tanstack/react-router";

import { newMessageId, newThreadId, randomUUID } from "~/lib/utils";
import { useSidechatDockStore } from "../../sidechatDockStore";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { sidechatTitleFromQuestion } from "@t3tools/client-runtime/state/sidechat";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

function reportFailure(title: string, failure: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: failure instanceof Error ? failure.message : "An error occurred.",
    }),
  );
}

/**
 * Side chat commands. The server hands the parent's context to the side chat
 * on its first turn, so asking only needs a thread linked to its parent and
 * the question; the parent is never written to.
 */
export function useSidechatActions() {
  const navigate = useNavigate();
  const dispatch = useAtomCommand(orchestrationEnvironment.v2.dispatchCommand, {
    reportFailure: false,
  });
  const startTurn = useAtomCommand(threadEnvironment.startTurn, { reportFailure: false });
  const updateMetadata = useAtomCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const interruptTurn = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });

  /**
   * Creates a side chat under `parent` and sends its first question. Resolves to whether the
   * question was sent, so the caller can hand the text back when it was not.
   */
  const ask = async (input: {
    readonly parent: EnvironmentThreadShell;
    readonly question: string;
    readonly modelSelection: ModelSelection;
  }): Promise<boolean> => {
    const { parent, question, modelSelection } = input;
    const parentRef = scopeThreadRef(parent.environmentId, parent.id);
    const threadId = newThreadId();
    const created = await dispatch({
      environmentId: parent.environmentId,
      input: {
        type: "thread.fork",
        kind: "sidechat",
        commandId: CommandId.make(randomUUID()),
        sourceThreadId: parent.id,
        targetThreadId: threadId,
        sourcePoint: { type: "latest_stable" },
        title: sidechatTitleFromQuestion(question),
        createdBy: "user",
        creationSource: "web",
      },
    });
    if (created._tag === "Failure") {
      if (!isAtomCommandInterrupted(created)) {
        reportFailure("Could not start side chat", squashAtomCommandFailure(created));
      }
      return false;
    }
    useSidechatDockStore.getState().setActive(parentRef, threadId);
    const sent = await startTurn({
      environmentId: parent.environmentId,
      input: {
        threadId,
        message: { messageId: newMessageId(), role: "user", text: question, attachments: [] },
        modelSelection,
        runtimeMode: parent.runtimeMode,
        interactionMode: "default",
      },
    });
    if (sent._tag === "Failure" && !isAtomCommandInterrupted(sent)) {
      reportFailure("Could not send question", squashAtomCommandFailure(sent));
    }
    return sent._tag !== "Failure";
  };

  /** Follow-up in an existing side chat. The model picker's choice rides along. */
  const reply = async (input: {
    readonly threadRef: ScopedThreadRef;
    readonly text: string;
    readonly modelSelection: ModelSelection;
    readonly runtimeMode: EnvironmentThreadShell["runtimeMode"];
  }): Promise<boolean> => {
    const result = await startTurn({
      environmentId: input.threadRef.environmentId,
      input: {
        threadId: input.threadRef.threadId,
        message: { messageId: newMessageId(), role: "user", text: input.text, attachments: [] },
        modelSelection: input.modelSelection,
        runtimeMode: input.runtimeMode,
        interactionMode: "default",
      },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure("Could not send question", squashAtomCommandFailure(result));
    }
    return result._tag !== "Failure";
  };

  const stop = async (threadRef: ScopedThreadRef) => {
    await interruptTurn({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId },
    });
  };

  /** "Open as full thread": clears the marker so it becomes an ordinary thread, then opens it. */
  const promote = async (threadRef: ScopedThreadRef, parentRef: ScopedThreadRef) => {
    const result = await updateMetadata({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, kind: null },
    });
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) {
        reportFailure("Could not open side chat", squashAtomCommandFailure(result));
      }
      return;
    }
    useSidechatDockStore.getState().setActive(parentRef, null);
    await navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: threadRef.environmentId, threadId: threadRef.threadId },
    });
  };

  return { ask, reply, stop, promote };
}
