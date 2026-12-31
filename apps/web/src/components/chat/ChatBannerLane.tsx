import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProviderFailureClass } from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { Dispatch, SetStateAction } from "react";
import {
  dismissProviderStatusBannerForSession,
  ProviderStatusBanner,
} from "./ProviderStatusBanner";
import { dismissThreadErrorBannerForSession, ThreadErrorBanner } from "./ThreadErrorBanner";
import { observeResize } from "~/lib/observeResize";
import type { ProviderPickerPrompt } from "@t3tools/client-runtime/provider-picker";
import { NoProviderPrompt } from "../onboarding/NoProviderPrompt";

/**
 * ViewCode: the lane floats over the canvas, and the draft hero centres in the canvas below it
 * (viewcode-chat.css reads `--chat-banner-lane-height`). The lane wraps as the column narrows,
 * so its height is measured rather than guessed; written straight to the canvas's style, since a
 * notice changing is no reason to render the view again.
 */
function observeBannerLaneHeight(lane: HTMLDivElement | null) {
  const host = lane?.parentElement;
  if (!lane || !host) return;
  return observeResize(lane, ([entry]) => {
    host.style.setProperty(
      "--chat-banner-lane-height",
      `${Math.ceil(entry?.contentRect.height ?? 0)}px`,
    );
  });
}

/**
 * The banners pinned above the timeline. The dismiss handlers are built here from plain
 * values, so a ChatView render that changes neither banner leaves both cached.
 */
export function ChatBannerLane(props: {
  environmentId: EnvironmentId;
  /** ViewCode: brings the provider picker back when the server has no AI tool on. */
  providerPickerPrompt: ProviderPickerPrompt;
  providerStatus: ServerProvider | null;
  providerStatusDismissalKey: string | null;
  onOpenProviderSetup: (instanceId: ProviderInstanceId) => void;
  threadId: ThreadId;
  threadError: string | null;
  threadErrorClass: OrchestrationV2ProviderFailureClass | null;
  threadErrorCode: string | null;
  threadErrorBannerKey: string | null;
  setThreadError: (threadId: ThreadId | null, error: string | null) => void;
  setThreadErrorBannerDismissTick: Dispatch<SetStateAction<number>>;
}) {
  const {
    providerStatus,
    providerStatusDismissalKey,
    onOpenProviderSetup,
    threadId,
    threadError,
    threadErrorClass,
    threadErrorCode,
    threadErrorBannerKey,
    setThreadError,
    setThreadErrorBannerDismissTick,
  } = props;
  return (
    <div
      ref={observeBannerLaneHeight}
      className="chat-banner-lane pointer-events-none absolute top-0 z-30 flex flex-col"
    >
      <NoProviderPrompt environmentId={props.environmentId} prompt={props.providerPickerPrompt} />
      <ProviderStatusBanner
        environmentId={props.environmentId}
        status={providerStatus}
        onDismiss={() => dismissProviderStatusBannerForSession(providerStatusDismissalKey)}
        onOpenProviderSetup={onOpenProviderSetup}
      />
      <ThreadErrorBanner
        error={threadError}
        errorClass={threadErrorClass}
        errorCode={threadErrorCode}
        onDismiss={() => {
          setThreadError(threadId, null);
          dismissThreadErrorBannerForSession(threadErrorBannerKey);
          setThreadErrorBannerDismissTick((tick) => tick + 1);
        }}
      />
    </div>
  );
}
