import { memo, useEffect, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { SquareIcon, Volume2Icon } from "lucide-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ReadAloudSettings } from "@t3tools/contracts/readAloud";
import { readAloudButtonAction } from "@t3tools/client-runtime/read-aloud";

import { getClientSettings, useClientSettings } from "~/hooks/useSettings";
import {
  isReadAloudSupported,
  type ReadAloudNotice,
  speakReadAloud,
  stopReadAloud,
  useReadAloudStore,
} from "~/lib/readAloudPlayer";
import { useReadAloudEnvironmentId, useVoiceModels } from "~/state/voiceModels";
import { readAloudController, warmReadAloud } from "../../speech/readAloud";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { toastManager } from "../ui/toast";
import { threadLinkOrigins } from "./MarkdownThreadLink";

/** Shows `title` and the error when reading message `id` failed. */
export function toastReadAloudError(id: string, title: string) {
  const result = readAloudController.getSnapshot();
  if (result.id === id && result.status === "error")
    toastManager.add({ type: "error", title, description: result.error });
}

type ReadAloudButtonProps = {
  id: string;
  text: string;
  environmentId: EnvironmentId;
  /** The reply's host's `windowsDrivePaths` capability. */
  windowsDrivePaths: boolean | undefined;
};

export function ReadAloudButton(props: ReadAloudButtonProps) {
  const settings = useClientSettings((value) => value.readAloud);
  if (settings.provider === "off") return null;
  return <EnabledReadAloudButton {...props} settings={settings} />;
}

function EnabledReadAloudButton({
  id,
  text,
  settings,
  environmentId,
  windowsDrivePaths,
}: ReadAloudButtonProps & { settings: ReadAloudSettings }) {
  const action = useSyncExternalStore(readAloudController.subscribe, () =>
    readAloudButtonAction(readAloudController.getSnapshot(), id),
  );
  const error = useSyncExternalStore(readAloudController.subscribe, () => {
    const state = readAloudController.getSnapshot();
    return state.id === id ? state.error : undefined;
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loading the environment's local model while replies are on screen hides its startup from the first click.
  useEffect(() => warmReadAloud(settings), [settings]);
  const gt = useGT();
  const reading = action !== "read";
  const label =
    action === "stop" || action === "cancel"
      ? gt`Stop reading`
      : action === "resume"
        ? gt`Resume reading`
        : gt`Read aloud`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="xs"
            // The player above the composer shows what is being read; this only marks which reply.
            variant={reading ? "ghost" : "ghost-muted"}
            aria-label={label}
            aria-pressed={reading}
            onClick={async () => {
              await readAloudController.toggle(id, text, settings, {
                windowsDrivePaths,
                appOrigins: threadLinkOrigins(environmentId),
              });
              toastReadAloudError(id, gt`Could not read aloud`);
            }}
          >
            <Volume2Icon className="size-3" />
          </Button>
        }
      />
      <TooltipPopup>
        {action === "cancel" ? gt`Cancel speech generation` : (error ?? label)}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * ViewCode's speaker toggle (system voice or the downloaded Kokoro voice) in an assistant
 * reply's action row. Hidden where no voice can read.
 */
export const ViewCodeReadAloudButton = memo(function ViewCodeReadAloudButton({
  messageKey,
  markdown,
}: {
  messageKey: string;
  markdown: string;
}) {
  const playing = useReadAloudStore((state) => state.playingKey === messageKey);
  const notice = useReadAloudStore((state) =>
    state.notice?.key === messageKey ? state.notice : null,
  );
  if (!isReadAloudSupported()) return null;
  const label = playing ? "Stop reading" : "Read aloud";

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={label}
              onClick={() =>
                playing
                  ? stopReadAloud()
                  : speakReadAloud(messageKey, markdown, getClientSettings())
              }
              type="button"
              size="xs"
              variant="ghost-muted"
            />
          }
        >
          {playing ? <SquareIcon className="size-3" /> : <Volume2Icon className="size-3" />}
        </TooltipTrigger>
        <TooltipPopup>
          <p>{label}</p>
        </TooltipPopup>
      </Tooltip>
      {notice ? <ReadAloudFallbackNotice notice={notice} /> : null}
    </>
  );
});

/** One line beside the button: why the system voice read this reply, and the download's progress. */
function ReadAloudFallbackNotice({ notice }: { notice: ReadAloudNotice }) {
  const environmentId = useReadAloudEnvironmentId();
  const { state } = useVoiceModels(notice.reason === "downloading" ? environmentId : null);
  const tier = state?.tiers.find((each) => each.tier === notice.tier);
  const percent =
    tier?.phase === "downloading" && tier.totalBytes
      ? Math.floor((tier.downloadedBytes / tier.totalBytes) * 100)
      : null;
  const text =
    notice.reason === "downloading"
      ? tier?.phase === "ready"
        ? "Natural voice downloaded. Replies use it from now on."
        : tier?.phase === "failed"
          ? "The natural voice couldn't download, so the system voice read this."
          : `Downloading the natural voice${percent === null ? "" : ` (${percent}%)`}. The system voice reads until it's ready.`
      : notice.reason === "failed"
        ? "The natural voice couldn't download, so the system voice read this."
        : notice.reason === "unavailable"
          ? "The natural voice isn't available here, so the system voice read this."
          : "The natural voice couldn't start, so the system voice read this.";

  return (
    <span className="min-w-0 text-muted-foreground" role="status">
      {text}{" "}
      <Link
        to="/settings/appearance"
        hash="appearance-read-aloud"
        className="underline underline-offset-2"
      >
        Settings
      </Link>
    </span>
  );
}
