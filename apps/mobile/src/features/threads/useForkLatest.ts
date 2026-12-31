import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveLatestForkTarget } from "@t3tools/client-runtime/state/threads";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useMessages } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { watchShownPage } from "./threadForkNavigation";
import { useForkFromRun } from "./useForkFromRun";

/**
 * `/fork`: forks from the chat's last reply, loading earlier history when that reply is not on
 * the phone yet. `consumeCommand` clears the draft once there is something to fork.
 */
export function useForkLatest(environmentId: EnvironmentId, threadId: ThreadId, title: string) {
  const messages = useMessages();
  const { fork, busy } = useForkFromRun(environmentId, title);
  return async (consumeCommand: () => void) => {
    if (busy) return;
    const ref = scopeThreadRef(environmentId, threadId);
    const stillOnSourcePage = watchShownPage();
    const target = await resolveLatestForkTarget(
      appAtomRegistry,
      environmentThreadDetails.latestForkTargetAtom(ref),
      threadEnvironment.loadEarlierHistory,
    );
    if (!stillOnSourcePage()) return;
    if (!target) {
      Dialog.alert(
        messages(appAtomRegistry.get(environmentThreadDetails.forkUnavailableMessageAtom(ref))),
      );
      return;
    }
    consumeCommand();
    fork(target);
  };
}
