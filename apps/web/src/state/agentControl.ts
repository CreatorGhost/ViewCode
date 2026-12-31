import { useAtomValue } from "@effect/atom-react";
import { createAgentControlEnvironmentAtoms } from "@t3tools/client-runtime/state/agent-control";
import type { AgentControlState } from "@t3tools/contracts/agentControl";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { connectionAtomRuntime } from "../connection/runtime";

export const agentControlEnvironment = createAgentControlEnvironmentAtoms(connectionAtomRuntime);

const EMPTY: ReadonlyMap<string, AgentControlState> = new Map();

/**
 * Paused agents and queued agent messages by thread id. Empty until the
 * server answers, and on servers without agent control (the stream fails).
 */
export const environmentAgentControlAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): ReadonlyMap<string, AgentControlState> => {
    const result = get(agentControlEnvironment.control({ environmentId, input: {} }));
    return Option.match(AsyncResult.value(result), {
      onNone: () => EMPTY,
      onSome: (states) => new Map(states.map((state) => [String(state.threadId), state])),
    });
  }).pipe(Atom.withLabel(`web-agent-control:${environmentId}`)),
);

export function useAgentControl(
  environmentId: EnvironmentId,
): ReadonlyMap<string, AgentControlState> {
  return useAtomValue(environmentAgentControlAtom(environmentId));
}
