import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { createThreadVisitTracker } from "@t3tools/client-runtime/state/thread-visits";
import * as Atom from "effect/reactivity/Atom";

import { environmentCatalog } from "../connection/catalog";
import { threadOpens } from "./threadOpens";
import { appOpenedAtAtom, environmentThreadShells, threadEnvironment } from "./threads";

// A scheduled wake can take effect without a newer server update, so the tracker is told when
// one does. The shell's updatedAt ticks while a run streams; the tracker follows it outside React.
const wakeAwareVisitShell = Atom.family((key: string) => {
  const ref = parseThreadKey(key);
  return Atom.make((get) => {
    const shell = get(environmentThreadShells.nativeThreadShellAtom(ref));
    if (shell === null) return null;
    const nowMs = Date.now();
    const wokeAt = threadWokeAt(shell, { now: new Date(nowMs).toISOString() });
    const wakeAtMs = shell.snoozedUntil == null ? NaN : Date.parse(shell.snoozedUntil);
    if (wokeAt === null && wakeAtMs > nowMs) {
      const timer = setTimeout(
        () => get.refreshSelf(),
        Math.min(wakeAtMs - nowMs + 50, 2_147_483_647),
      );
      get.addFinalizer(() => clearTimeout(timer));
    }
    return { ...shell, wokeAt };
  }).pipe(Atom.withLabel(`mobile-thread-visit-shell:${key}`));
});

/**
 * Mounted by the open chat: records the visit with the command web uses (`thread.visit`), which
 * is what clears Home's Done mark here and on every other client. A chat left open while the
 * app is in the background is not being read, so nothing is recorded until the app returns.
 */
export const threadVisitTracker = createThreadVisitTracker({
  threadOpens,
  threadShellAtom: (ref) => wakeAwareVisitShell(threadKey(ref)),
  sessionGenerationAtom: environmentCatalog.sessionGenerationAtom,
  visit: threadEnvironment.visit,
  viewingAtom: Atom.make((get) => get(appOpenedAtAtom) !== null).pipe(
    Atom.withLabel("mobile-app-viewed"),
  ),
});
