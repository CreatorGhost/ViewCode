import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

import type { DraftState } from "./scheduledTasksSettings.logic";

/** A new-task form asked for from outside Settings: the command palette or the composer's clock. */
export interface ScheduledTaskCreateRequest {
  /** Where the task should run; the page falls back to its own default when it cannot. */
  readonly environmentId?: EnvironmentId | undefined;
  readonly template?: Partial<DraftState> | undefined;
}

export const useScheduledTaskCreateRequest = create<{
  request: ScheduledTaskCreateRequest | null;
}>(() => ({ request: null }));

/** Call before navigating to Settings → Scheduled tasks; the page opens its new-task form once. */
export function requestScheduledTaskCreate(request: ScheduledTaskCreateRequest = {}): void {
  useScheduledTaskCreateRequest.setState({ request });
}

/** Drops a request the page has opened, unless a newer one replaced it. */
export function clearScheduledTaskCreateRequest(taken: ScheduledTaskCreateRequest): void {
  if (useScheduledTaskCreateRequest.getState().request === taken) {
    useScheduledTaskCreateRequest.setState({ request: null });
  }
}
