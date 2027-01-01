import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/models";
import { canForkProjectedAssistantItem } from "@t3tools/client-runtime/state/thread-workflows";
import type { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react-native";
import { type ColorValue, Pressable } from "react-native";

import { SymbolView } from "../../components/AppSymbol";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { useThreadShell } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { environmentThreadDetails } from "../../state/threads";
import { useV2ItemSupport } from "../../state/v2-item-support";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { assistantReplyRow } from "./assistantFork";
import { useForkFromRun } from "./useForkFromRun";

/** "Fork from this response" under a finished reply, where web and the Nitro client have it. */
export function AssistantForkButton(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly messageId: MessageId;
  readonly tintColor: ColorValue;
}) {
  const ref = scopeThreadRef(props.environmentId, props.threadId);
  const rows = useAtomValue(environmentThreadDetails.quietVisibleTurnItemsAtom(ref));
  const canOperate = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const row = assistantReplyRow(rows, props.messageId);
  // A copied reply (a message fork's, an import's) has no run to fork from.
  if (!canOperate || row === null || row.item.runId === null) return null;
  return <ForkControl {...props} row={row} />;
}

function ForkControl(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly tintColor: ColorValue;
  readonly row: ThreadStructureVisibleTurnItem;
}) {
  const gt = useGT();
  const { row } = props;
  const support = useV2ItemSupport({
    environmentId: props.environmentId,
    sourceThreadId: row.sourceThreadId,
    sourceItemId: row.sourceItemId,
  });
  const title = useThreadShell(scopeThreadRef(props.environmentId, props.threadId))?.title ?? "";
  const { fork, busy } = useForkFromRun(props.environmentId, title);
  const runId = row.item.runId;
  if (
    runId === null ||
    !canForkProjectedAssistantItem({
      projectedItem: row,
      capabilities: support.providerSession?.capabilities,
    })
  ) {
    return null;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`Fork from this response`}
      disabled={busy}
      hitSlop={4}
      onPress={() => void fork({ sourceThreadId: row.sourceThreadId, runId })}
      className="size-7 items-center justify-center disabled:opacity-40"
    >
      {busy ? (
        <AppActivityIndicator size="small" />
      ) : (
        <SymbolView
          name="arrow.triangle.branch"
          size={13}
          tintColor={props.tintColor}
          type="monochrome"
        />
      )}
    </Pressable>
  );
}
