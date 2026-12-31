/**
 * ViewCode: the threads paused through the agent Stop control, until Resume.
 *
 * `AgentMessaging` owns the set. It is its own service so a worker that speaks for the server
 * (the merge wake in `ThreadSettlementService`) can leave a paused thread alone without
 * depending on agent messaging. Memory only: a restart forgets pauses, as it always did.
 */
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

export class AgentPause extends Context.Service<AgentPause, Set<ThreadId>>()(
  "t3/agents/AgentPause",
) {}

/** One set per server: layers memoize by reference, so every user of this layer shares it. */
export const layer = Layer.sync(AgentPause, () => new Set<ThreadId>());
