import { EnvironmentId, MessageId, RunId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vite-plus/test";

import { FORK_NEEDS_OWN_REPLY, FORK_UNAVAILABLE } from "./composerDispatch.ts";
import { v2Now, v2Projection, v2ThreadId } from "./orchestrationV2TestFixtures.ts";
import { createEnvironmentThreadDetailAtoms } from "./threadDetail.ts";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "./threadState.ts";

// ViewCode guard: a message fork's replies are copies without a run, so `/fork` has no response
// to fork from until the chat gets one. It said "Cannot fork from the last response."
it("says a chat needs its own reply when /fork only finds copied ones", () => {
  const ref = { environmentId: EnvironmentId.make("environment-1"), threadId: v2ThreadId };
  const reply = (runId: RunId | null): OrchestrationV2TurnItem => ({
    id: TurnItemId.make("item-reply"),
    threadId: v2ThreadId,
    runId,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    status: "completed",
    title: null,
    startedAt: v2Now,
    completedAt: v2Now,
    updatedAt: v2Now,
    type: "assistant_message",
    messageId: MessageId.make("message-reply"),
    text: "Done",
    streaming: false,
  });
  const read = (items: ReadonlyArray<OrchestrationV2TurnItem>) => {
    const projection: OrchestrationV2ThreadProjection = {
      ...v2Projection,
      turnItems: [...items],
      visibleTurnItems: items.map((item, position) => ({
        position,
        visibility: "local",
        sourceThreadId: v2ThreadId,
        sourceItemId: item.id,
        item,
      })),
    };
    const stateAtom = Atom.make(
      AsyncResult.success({ ...EMPTY_ENVIRONMENT_THREAD_STATE, data: Option.some(projection) }),
    );
    const details = createEnvironmentThreadDetailAtoms(() => stateAtom);
    const registry = AtomRegistry.make();
    const result = {
      target: registry.get(details.latestForkTargetAtom(ref)),
      message: registry.get(details.forkUnavailableMessageAtom(ref)),
    };
    registry.dispose();
    return result;
  };
  expect(read([reply(null)])).toEqual({ target: null, message: FORK_NEEDS_OWN_REPLY });
  expect(read([])).toEqual({ target: null, message: FORK_NEEDS_OWN_REPLY });
  expect(read([reply(RunId.make("run-1"))]).message).toBe(FORK_UNAVAILABLE);
  // Nothing loaded says nothing about the chat's replies.
  const unloaded = createEnvironmentThreadDetailAtoms(() => Atom.make(AsyncResult.initial()));
  const registry = AtomRegistry.make();
  expect(registry.get(unloaded.forkUnavailableMessageAtom(ref))).toBe(FORK_UNAVAILABLE);
  expect(registry.get(unloaded.forkUnavailableMessageAtom(null))).toBe(FORK_UNAVAILABLE);
  registry.dispose();
});
