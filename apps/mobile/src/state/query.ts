import { RegistryContext, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { msg, useMessages } from "gt-react-native";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { use, useCallback, useEffect } from "react";
import type { MessageResolver } from "../i18n/messages";

const EMPTY_ASYNC_RESULT_ATOM = Atom.make(AsyncResult.initial<never, never>(false)).pipe(
  Atom.withLabel("mobile-environment-query:empty"),
);

// Share the retry budget across readers without retaining registries or query atoms.
const interruptedQueryRetries = new WeakMap<
  AtomRegistry.AtomRegistry,
  WeakSet<Atom.Atom<unknown>>
>();

export interface EnvironmentQueryView<A> {
  readonly data: A | null;
  readonly successResult: AsyncResult.Success<A, unknown> | null;
  readonly error: string | null;
  readonly failure: unknown;
  readonly isPending: boolean;
  readonly isSuccess: boolean;
  readonly refresh: () => void;
}

/** What a request cut off by a dropped connection says; it carries no error of its own. */
export const ENVIRONMENT_REQUEST_INTERRUPTED = msg("The connection dropped before this finished.");

export function formatEnvironmentQueryError(
  cause: Cause.Cause<unknown>,
  resolve: MessageResolver,
): string {
  if (Cause.hasInterruptsOnly(cause)) return resolve(ENVIRONMENT_REQUEST_INTERRUPTED);
  const error = Cause.squash(cause);
  return error instanceof Error && error.message.trim().length > 0
    ? error.message
    : resolve(msg("The environment request failed."));
}

export function useEnvironmentQuery<A, E>(
  atom: Atom.Atom<AsyncResult.AsyncResult<A, E>> | null,
): EnvironmentQueryView<A> {
  const registry = use(RegistryContext);
  const selectedAtom = atom ?? EMPTY_ASYNC_RESULT_ATOM;
  const result = useAtomValue(selectedAtom);
  const refreshAtom = useAtomRefresh(selectedAtom);
  const resolve = useMessages();
  let retried = interruptedQueryRetries.get(registry);
  if (retried === undefined) {
    retried = new WeakSet();
    interruptedQueryRetries.set(registry, retried);
  }
  const refresh = useCallback(() => {
    retried.delete(selectedAtom);
    refreshAtom();
  }, [retried, selectedAtom, refreshAtom]);
  const interrupted = result._tag === "Failure" && Cause.hasInterruptsOnly(result.cause);
  const recovering = interrupted && (result.waiting || !retried.has(selectedAtom));
  // Retry once per interrupted run, so a cancelled load is not shown as an error. Success or an
  // explicit retry restores the budget.
  useEffect(() => {
    if (atom === null || registry.get(selectedAtom) !== result) return;
    if (result._tag === "Success" && !result.waiting) {
      retried.delete(selectedAtom);
    } else if (recovering && !result.waiting && !retried.has(selectedAtom)) {
      retried.add(selectedAtom);
      refreshAtom();
    }
  }, [atom, recovering, result, refreshAtom, registry, selectedAtom, retried]);
  return {
    data: AsyncResult.getOrElse(result, () => null),
    // Data may be structurally shared; only a settled success proves a new response.
    successResult: result._tag === "Success" && !result.waiting ? result : null,
    failure: result._tag === "Failure" && !recovering ? Cause.squash(result.cause) : null,
    error:
      result._tag === "Failure" && !recovering
        ? formatEnvironmentQueryError(result.cause, resolve)
        : null,
    isPending: atom !== null && (result.waiting || recovering),
    isSuccess: result._tag === "Success",
    refresh,
  };
}
