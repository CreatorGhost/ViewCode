import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextWindowSnapshot } from "~/lib/contextWindow";
import { useClaudeCacheBanner } from "./useClaudeCacheBanner";
import { useImagePayloadBanner } from "./useImagePayloadBanner";
import { liveEditedFilesBanner } from "./useLiveEditedFilesBanner";
import { useUsageResumeBanner } from "./useUsageResumeBanner";
import { useViewcodeToolsBanner } from "./useViewcodeToolsBanner";
import type { ViewCodeBannerThread } from "./viewcodeChatView";

export function useViewCodeThreadBanners(input: {
  threadRef: ScopedThreadRef | null;
  thread: ViewCodeBannerThread;
  provider: string | null | undefined;
  running: boolean;
  /** Files the running turn has edited so far. */
  editedFiles: ReadonlyArray<string>;
  runningRunId: string | null;
  workspaceRoot: string | undefined;
  contextWindow: ContextWindowSnapshot | null;
  onCompact: (() => void) | null;
  onOpenWorkingTreeDiff: (filePath?: string) => void;
}) {
  const { thread } = input;
  const threadId = input.threadRef?.threadId ?? null;
  const usage = useUsageResumeBanner({
    threadRef: input.threadRef,
    activities: thread?.activities ?? [],
    session: thread?.session ?? null,
    latestTurn: thread?.latestTurn ?? null,
  });
  const images = useImagePayloadBanner({
    threadId,
    messages: thread?.imageMessages ?? [],
    providerName: input.provider,
  });
  const tools = useViewcodeToolsBanner({
    threadId,
    activities: thread?.activities ?? [],
    sessionProviderName: thread?.session?.providerName,
  });
  const { item: cache } = useClaudeCacheBanner({
    threadId,
    isClaude: input.provider === "claudeAgent" && thread?.session?.providerName === "claudeAgent",
    running: input.running,
    model: thread?.model,
    contextWindow: input.contextWindow,
    onCompact: input.onCompact,
  });
  const files = liveEditedFilesBanner({
    files: input.editedFiles,
    runningTurnId: input.runningRunId,
    workspaceRoot: input.workspaceRoot,
    onOpenWorkingTreeDiff: input.onOpenWorkingTreeDiff,
  });
  return { usage, items: [usage, images, tools, cache, files].filter((item) => item !== null) };
}
