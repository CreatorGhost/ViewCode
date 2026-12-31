import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { mSource } from "gt-react-native";
import type { MessageResolver } from "../i18n/messages";

// Host timestamps may carry UTC offsets or mixed fractions, so text order is not time order.
export function compareTimestamps(left: string, right: string): number {
  return (Date.parse(left) || 0) - (Date.parse(right) || 0);
}

export function relativeTime(
  input: string,
  nowMs: number = Date.now(),
  resolve: MessageResolver = mSource,
): string {
  return formatCompactRelativeTime(input, resolve, nowMs);
}
