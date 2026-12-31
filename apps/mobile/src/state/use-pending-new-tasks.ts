import { useAtomValue } from "@effect/atom-react";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import * as Atom from "effect/reactivity/Atom";
import { useMemo } from "react";
import {
  type PendingNewTask,
  type ThreadOutboxSendGate,
  buildPendingNewTasks,
} from "./pending-new-tasks-model";
import { flattenQueuedThreadMessages } from "./thread-outbox-model";
import { threadOutboxShellStatusesAtom, useThreadOutboxMessages } from "./use-thread-outbox";
import { environmentSession, sessionHasScope } from "./session";
import { workspaceConnections } from "./workspace";
import { composerDraftsAtom } from "./use-composer-drafts";

export type {
  PendingDraftTask,
  PendingNewTask,
  PendingQueuedTask,
} from "./pending-new-tasks-model";

// ViewCode's outbox drain retries without a per-message backoff marker, so none is retrying here.
const NO_RETRYING_MESSAGES = {};

const threadOutboxSendGateAtom = Atom.make((get): ThreadOutboxSendGate => {
  const connected = get(workspaceConnections.environmentsAtom).flatMap((environment) =>
    environment.connectionState === "connected" ? [environment.environmentId] : [],
  );
  return {
    connectedEnvironmentIds: new Set(connected),
    operableEnvironmentIds: new Set(
      connected.filter((environmentId) =>
        sessionHasScope(
          get(environmentSession.sessionStateAtom(environmentId)),
          AuthOrchestrationOperateScope,
        ),
      ),
    ),
    shellStatuses: get(threadOutboxShellStatusesAtom),
    retryingMessageIds: NO_RETRYING_MESSAGES,
    heldMessageIds: {},
  };
}).pipe(Atom.withLabel("mobile:pending-new-tasks:send-gate"));

export function usePendingNewTasks(): ReadonlyArray<PendingNewTask> {
  const queuedMessagesByThreadKey = useThreadOutboxMessages();
  const drafts = useAtomValue(composerDraftsAtom);
  const sendGate = useAtomValue(threadOutboxSendGateAtom);
  return useMemo(
    () =>
      buildPendingNewTasks({
        queuedMessages: flattenQueuedThreadMessages(queuedMessagesByThreadKey),
        drafts,
        sendGate,
      }),
    [queuedMessagesByThreadKey, drafts, sendGate],
  );
}
