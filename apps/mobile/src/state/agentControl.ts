import { useAtomValue } from "@effect/atom-react";
import { createAgentControlEnvironmentAtoms } from "@t3tools/client-runtime/state/agent-control";
import type { AgentControlState } from "@t3tools/contracts/agentControl";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useMemo } from "react";

import { connectionAtomRuntime } from "../connection/runtime";

export const agentControlEnvironment = createAgentControlEnvironmentAtoms(connectionAtomRuntime);

const EMPTY: ReadonlyMap<string, AgentControlState> = new Map();

/**
 * Paused agents and queued agent messages across environments, keyed by
 * `${environmentId}:${threadId}`. Environments whose server has no agent
 * control (the stream fails) or has not answered yet contribute nothing.
 */
const agentControlByThreadKeyAtom = Atom.family((environmentKey: string) =>
  Atom.make((get): ReadonlyMap<string, AgentControlState> => {
    if (environmentKey === "") return EMPTY;
    const byThreadKey = new Map<string, AgentControlState>();
    for (const environmentId of environmentKey.split("\n") as EnvironmentId[]) {
      const result = get(agentControlEnvironment.control({ environmentId, input: {} }));
      const states = Option.getOrUndefined(AsyncResult.value(result));
      for (const state of states ?? []) {
        byThreadKey.set(`${environmentId}:${state.threadId}`, state);
      }
    }
    return byThreadKey.size === 0 ? EMPTY : byThreadKey;
  }).pipe(Atom.withLabel(`mobile-agent-control:${environmentKey}`)),
);

/**
 * One environment's paused agents and queued agent messages by thread id;
 * empty until the server answers, and on servers without agent control.
 */
export const environmentAgentControlAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): ReadonlyMap<string, AgentControlState> => {
    const result = get(agentControlEnvironment.control({ environmentId, input: {} }));
    const states = Option.getOrUndefined(AsyncResult.value(result));
    return states === undefined || states.length === 0
      ? EMPTY
      : new Map(states.map((state) => [String(state.threadId), state]));
  }).pipe(Atom.withLabel(`mobile-agent-control-environment:${environmentId}`)),
);

export function useAgentControlByThreadKey(
  environmentIds: Iterable<EnvironmentId>,
): ReadonlyMap<string, AgentControlState> {
  const ids = [...environmentIds];
  ids.sort();
  const environmentKey = ids.join("\n");
  const atom = useMemo(() => agentControlByThreadKeyAtom(environmentKey), [environmentKey]);
  return useAtomValue(atom);
}
