import { settlePromise, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useState } from "react";

import { reviewEnvironment } from "../../state/review";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { undoReviewFixes } from "./ReviewFixUndoDialog.logic";

/** Asks the focused chat to offer undoing its review fixes (from the command palette). */
export const REVIEW_FIX_UNDO_OPEN_EVENT = "viewcode:review-fix-undo-open";

/**
 * Confirms undoing what a review fix session changed: the server reverts the session to its
 * checkpoint before the fix, conversation and files, the way "Edit from here" does.
 */
export function ReviewFixUndoDialog({
  threadRef,
  undoneTurns,
  blockedReason,
  onClose,
}: {
  threadRef: ScopedThreadRef;
  undoneTurns: number;
  blockedReason?: string | null;
  onClose: () => void;
}) {
  const undoFixes = useAtomCommand(reviewEnvironment.undoFixes, { reportFailure: false });
  const [pending, setPending] = useState(false);

  const undo = async () => {
    if (pending || blockedReason) return;
    setPending(true);
    const operation = await settlePromise(async () => {
      const completed = await undoReviewFixes(threadRef, (commandId) =>
        undoFixes({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, commandId },
        }),
      );
      if (completed) onClose();
    });

    setPending(false);

    if (operation._tag === "Failure") {
      const error = squashAtomCommandFailure(operation);
      toastManager.add({
        type: "error",
        title: "Could not undo the review fixes",
        description: error instanceof Error ? error.message : "An error occurred.",
      });
    }
  };

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Undo review fixes?</AlertDialogTitle>
          <AlertDialogDescription>
            {blockedReason ?? (
              <>
                Reverts this session to before the fixes: {undoneTurns}{" "}
                {undoneTurns === 1 ? "turn" : "turns"} and their file changes.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" disabled={pending} />}>
            Cancel
          </AlertDialogClose>
          <Button
            variant="destructive"
            disabled={pending || Boolean(blockedReason)}
            onClick={() => void undo()}
          >
            {pending ? "Undoing..." : "Undo fixes"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
