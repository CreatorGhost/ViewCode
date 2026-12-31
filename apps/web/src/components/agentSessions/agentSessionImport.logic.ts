import type { OrchestrationThreadShell } from "@t3tools/client-runtime/viewcodeThread";
import type { AgentSessionHiddenReason } from "@t3tools/contracts/agentSessions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";

export const HIDDEN_REASON_LABELS: Record<AgentSessionHiddenReason, string> = {
  subagent: "Sub-agent",
  "agent-message": "Started by another agent",
  internal: "Internal run",
  "too-short": "Too short",
  "no-user-text": "No message of yours",
  "in-viewcode": "Already in ViewCode",
  "in-t3code": "Also in T3 Code",
};

/** The importer names threads `import:<instance>:<session>`. */
function isImportedThreadId(threadId: string): boolean {
  return threadId.startsWith("import:");
}

/** An imported thread counts as continued once it runs a turn or starts a provider session. */
function isUntouchedImportedThread(
  thread: Pick<OrchestrationThreadShell, "latestTurn" | "session">,
): boolean {
  return thread.latestTurn === null && thread.session === null;
}

/** A project's active imported threads, newest first, marked by whether anyone continued them. */
export function importedThreadsForCleanup<
  T extends Pick<
    OrchestrationThreadShell,
    "id" | "projectId" | "archivedAt" | "createdAt" | "latestTurn" | "session"
  > & { readonly environmentId: EnvironmentId },
>(threads: ReadonlyArray<T>, projectRefs: ReadonlyArray<ScopedProjectRef>) {
  const inProject = (thread: T) =>
    projectRefs.some(
      (ref) => ref.environmentId === thread.environmentId && ref.projectId === thread.projectId,
    );
  return threads
    .filter(
      (thread) => isImportedThreadId(thread.id) && thread.archivedAt === null && inProject(thread),
    )
    .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt))
    .map((thread) => ({ thread, untouched: isUntouchedImportedThread(thread) }));
}
