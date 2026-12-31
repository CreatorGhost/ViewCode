import { useCallback } from "react";
import { useNavigation } from "@react-navigation/native";
import { Alert } from "react-native";
import { removeThreadOutboxMessage } from "../../state/thread-outbox-removal";
import { clearComposerDraftContent } from "../../state/use-composer-drafts";
import type { PendingNewTask } from "../../state/use-pending-new-tasks";
import {
  editingQueuedMessageIdsAtom,
  holdEditingQueuedMessage,
  releaseEditingQueuedMessage,
} from "../../state/use-thread-outbox";
import { scopedThreadKey } from "../../lib/scopedEntities";
import {
  launchingCreationIds,
  pendingThreadCreationOutcomesAtom,
} from "../../state/pending-thread-creation";
import type { QueuedThreadMessage } from "../../state/thread-outbox-model";
import { environmentThreadShells } from "../../state/threads";
import { appAtomRegistry } from "../../state/atom-registry";
import { voiceInputAtom } from "../voice-input/VoiceInputProvider";

// A repeated Delete tap would read the first confirmation's hold as an editor's and drop it.
const deletingMessageIds = new Set<string>();

/**
 * A thread the app knows, live or cached, means the task was sent, also when the reply was lost.
 * Its row is then only a leftover.
 */
function pendingTaskDelivery(message: QueuedThreadMessage): "unsent" | "sending" | "sent" {
  const { environmentId, threadId, messageId } = message;
  if (launchingCreationIds.has(messageId)) return "sending";
  const outcomes = appAtomRegistry.get(pendingThreadCreationOutcomesAtom);
  if (outcomes[scopedThreadKey(environmentId, threadId)]?.kind === "delivered") return "sent";
  return appAtomRegistry
    .get(environmentThreadShells.threadShellsAtom)
    .some((shell) => shell.environmentId === environmentId && shell.id === threadId)
    ? "sent"
    : "unsent";
}

export function usePendingTaskListActions(): {
  readonly openPendingTask: (pendingTask: PendingNewTask) => void;
  readonly confirmDeletePendingTask: (pendingTask: PendingNewTask) => void;
} {
  const navigation = useNavigation();

  const openPendingTask = useCallback(
    (pendingTask: PendingNewTask) => {
      navigation.navigate("NewTaskSheet", {
        screen: "NewTaskDraft",
        params: {
          environmentId: String(pendingTask.environmentId),
          projectId: String(pendingTask.projectId),
          ...(pendingTask.kind === "pending"
            ? { pendingTaskId: String(pendingTask.message.messageId) }
            : { draftId: pendingTask.draftKey }),
        },
      });
    },
    [navigation],
  );

  const confirmDeletePendingTask = useCallback((pendingTask: PendingNewTask) => {
    if (pendingTask.kind === "draft") {
      Alert.alert("Discard draft?", `“${pendingTask.title}” will be removed.`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            // Same reset a submit performs: the next task in this project
            // re-resolves project defaults instead of inheriting the pick.
            appAtomRegistry.get(voiceInputAtom).session.cancel(pendingTask.draftKey);
            clearComposerDraftContent(pendingTask.draftKey, {
              clearModelSelection: true,
              clearWorkspaceSelection: true,
            });
          },
        },
      ]);
      return;
    }
    // Hold delivery while the confirmation is open so a reconnect cannot send the task the
    // user is deleting. Keep an editor's hold unless removal succeeds.
    const messageId = pendingTask.message.messageId;
    if (deletingMessageIds.has(messageId)) return;
    const alertSending = () =>
      Alert.alert("Could not delete pending task", "The task is being sent.");
    const delivery = pendingTaskDelivery(pendingTask.message);
    if (delivery === "sending") return alertSending();
    deletingMessageIds.add(messageId);
    const heldByEditor = appAtomRegistry.get(editingQueuedMessageIdsAtom)[messageId];
    holdEditingQueuedMessage(messageId);
    const releaseUnlessEditing = () => {
      deletingMessageIds.delete(messageId);
      if (!heldByEditor) releaseEditingQueuedMessage(messageId);
    };
    const deleteTask = () => {
      const wasSent = pendingTaskDelivery(pendingTask.message) === "sent";
      void removeThreadOutboxMessage(
        pendingTask.message,
        undefined,
        () => pendingTaskDelivery(pendingTask.message) !== "sending",
      )
        .then((removed) => {
          if (!removed) {
            releaseUnlessEditing();
            return alertSending();
          }
          // Read before the release; the thread can also show up behind the question.
          if (wasSent || pendingTaskDelivery(pendingTask.message) === "sent") {
            Alert.alert(pendingTask.title, "The task had already been sent.");
          }
          deletingMessageIds.delete(messageId);
          releaseEditingQueuedMessage(messageId);
        })
        .catch((error) => {
          releaseUnlessEditing();
          Alert.alert(
            "Could not delete pending task",
            error instanceof Error ? error.message : "The pending task could not be removed.",
          );
        });
    };
    if (delivery === "sent") return deleteTask();
    Alert.alert(
      "Delete pending task?",
      `“${pendingTask.title}” has not been sent yet and will be removed from the outbox.`,
      [
        { text: "Cancel", style: "cancel", onPress: releaseUnlessEditing },
        { text: "Delete", style: "destructive", onPress: deleteTask },
      ],
      { onDismiss: releaseUnlessEditing },
    );
  }, []);

  return { openPendingTask, confirmDeletePendingTask };
}
