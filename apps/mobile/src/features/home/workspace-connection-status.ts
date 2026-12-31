import * as Workspace from "@t3tools/client-runtime/state/workspace";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { WorkspaceEnvironment, WorkspaceState } from "../../state/workspaceModel";
import { m } from "../../i18n/messages";

export type { WorkspaceConnectionStatusPresentation } from "@t3tools/client-runtime/state/workspace";

export function workspaceConnectionStatusPresentation(state: WorkspaceState, resolve = m) {
  return Workspace.workspaceConnectionStatusPresentation(state, resolve);
}

export interface WorkspaceFleetSubtitle {
  readonly lead: string;
  /** Rendered after a "·" separator; absent when `lead` says it all. */
  readonly tail: string | null;
  readonly tailTone: "muted" | "warning";
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * The Home brand block's subtitle: how many computers are enabled and how many
 * are reachable. Switched-off environments are not counted, matching how the
 * rest of the workspace state treats them.
 */
export function workspaceFleetSubtitle(
  networkStatus: WorkspaceState["networkStatus"],
  environments: ReadonlyArray<WorkspaceEnvironment>,
): WorkspaceFleetSubtitle {
  if (networkStatus === "offline") {
    return { lead: "You are offline", tail: null, tailTone: "muted" };
  }
  const enabled = environments.filter((environment) => environment.isEnabled);
  if (enabled.length === 0) {
    return { lead: "No computers connected", tail: null, tailTone: "muted" };
  }
  const online = enabled.filter((environment) => environment.connectionState === "connected");
  // Calm while everything is still dialling in; "offline" would be a false alarm.
  const settling = enabled.every(
    (environment) =>
      environment.connectionState === "connecting" ||
      environment.connectionState === "reconnecting",
  );
  if (online.length === 0 && settling) {
    return { lead: "Connecting…", tail: null, tailTone: "muted" };
  }
  const lead = plural(enabled.length, "computer");
  const offline = enabled.length - online.length;
  return offline > 0
    ? { lead, tail: `${offline} offline`, tailTone: "warning" }
    : { lead, tail: `${online.length} online`, tailTone: "muted" };
}

/** Menu subtitle for one environment. */
export function environmentConnectionLabel(phase: WorkspaceEnvironment["connectionState"]): string {
  if (phase === "connected") return "Online";
  if (phase === "connecting" || phase === "reconnecting") return "Reconnecting…";
  return "Offline";
}

/**
 * Status dot for the environment pill: "online" only when every environment in
 * scope (the selected one, or all enabled ones) is connected.
 */
export function selectedEnvironmentHealth(
  environments: ReadonlyArray<WorkspaceEnvironment>,
  selectedEnvironmentId: EnvironmentId | null,
): "online" | "attention" {
  const scoped =
    selectedEnvironmentId === null
      ? environments.filter((environment) => environment.isEnabled)
      : environments.filter((environment) => environment.environmentId === selectedEnvironmentId);
  return scoped.length > 0 &&
    scoped.every((environment) => environment.connectionState === "connected")
    ? "online"
    : "attention";
}
