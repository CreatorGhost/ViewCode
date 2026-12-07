import { projectEnvironmentConnectionSummary } from "@t3tools/client-runtime/state/presentation";
import type { WorkspaceEnvironment } from "@t3tools/client-runtime/state/workspace";

import type { EnvironmentPresentation } from "./environments";

export {
  isEnvironmentShellPending,
  projectWorkspaceState,
  type ServerConfigByEnvironmentId,
  type WorkspaceConnectionState,
  type WorkspaceEnvironment,
  type WorkspaceState,
} from "@t3tools/client-runtime/state/workspace";

export function projectWorkspaceEnvironment(
  environment: EnvironmentPresentation,
): WorkspaceEnvironment {
  return projectEnvironmentConnectionSummary(environment.environmentId, environment);
}
