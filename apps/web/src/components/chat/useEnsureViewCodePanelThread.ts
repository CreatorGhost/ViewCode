import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { useState } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";
import { readThreadShell, waitForThreadShell } from "../../state/entities";
import { readEnvironmentScope } from "../../state/session";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useAtomCommand } from "../../state/use-atom-command";
import { toastManager } from "../ui/toast";
import {
  makeEnsureViewCodePanelThread,
  type EnsureViewCodePanelThreadInput,
} from "./ensureViewCodePanelThread";

export function useEnsureViewCodePanelThread(input: EnsureViewCodePanelThreadInput) {
  const create = useAtomCommand(orchestrationEnvironment.v2.dispatchCommand, {
    reportFailure: false,
  });
  const createStable = useStableCallback(create);
  const [ensure] = useState(() =>
    makeEnsureViewCodePanelThread({
      create: createStable,
      readThread: readThreadShell,
      waitForThread: waitForThreadShell,
      canOperate: (environmentId) =>
        readEnvironmentScope(environmentId, AuthOrchestrationOperateScope),
      now: () => new Date().toISOString(),
    }),
  );
  const [isEnsuringPanelThread, setIsEnsuringPanelThread] = useState(false);
  const ensurePanelThread = useStableCallback(async () => {
    setIsEnsuringPanelThread(true);
    const result = await settlePromise(() => ensure(input));
    setIsEnsuringPanelThread(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: "Could not open thread panel",
        description: "The thread could not be saved. Your draft is still available. Try again.",
      });
      return null;
    }
    return result.value;
  });
  return { ensurePanelThread, isEnsuringPanelThread };
}
