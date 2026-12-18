import { getMessages, mSource, type M, type Msg } from "gt-react";

let current: M = mSource;

/**
 * ViewCode: resolves a `msg()` message in the language on screen, at call time, for code outside
 * React (toasts, stores). Components use `useMessages()` so they re-render on a switch.
 * Not gt-i18n's `m`: a production browser build never creates the I18nCache it reads, so every
 * call threw ("Cannot read I18nCache before it has been initialized").
 */
export const m: M = (message, values) => current(message, values);

/** The runtime calls this once a locale has loaded. Source text until the first load. */
export async function refreshMessages(): Promise<void> {
  current = await getMessages();
}

export type MessageResolver = M;

/** `T` as a constant table holds it: its `label` is still a `msg()` message for `m()` to resolve. */
export type Unresolved<T> = T extends unknown
  ? Omit<T, "label"> & { readonly label: string | Msg }
  : never;
