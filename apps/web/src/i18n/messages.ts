import type { M, Msg } from "gt-react";

/**
 * ViewCode: resolves a `msg()` message in the language on screen, at call time, for code outside
 * React (toasts, stores). Components use `useMessages()` so they re-render on a switch.
 */
export { m } from "gt-i18n";

export type MessageResolver = M;

/** `T` as a constant table holds it: its `label` is still a `msg()` message for `m()` to resolve. */
export type Unresolved<T> = T extends unknown
  ? Omit<T, "label"> & { readonly label: string | Msg }
  : never;
