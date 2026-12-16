import type { M } from "gt-react-native";

/**
 * ViewCode: resolves a `msg()` message in the language on screen, at call time, for code outside
 * React (alerts, stores, notifications). Components use `useMessages()` so they re-render on a switch.
 */
export { m } from "gt-i18n";

export type MessageResolver = M;
