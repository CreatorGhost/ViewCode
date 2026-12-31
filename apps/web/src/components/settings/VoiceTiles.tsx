import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VoiceModelDownloadState, VoiceModelKey } from "@t3tools/contracts/voiceModels";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useGT } from "gt-react";
import { DownloadIcon, XIcon } from "lucide-react";
import { type ReactNode, type SVGProps, useState } from "react";

import { cn } from "~/lib/utils";
import { useAtomCommand } from "~/state/use-atom-command";
import { useVoiceModels, voiceModelEnvironment } from "~/state/voiceModels";
import { Button } from "../ui/button";
import { useSpeechModelSizeFormatter } from "./SpeechModelComparison";

/** Where the speech work happens, as the Voice cards name it. */
export type VoicePlace = "computer" | "online" | "remote";

/** Same line weight and box as the Connect device pictures, drawn in `currentColor`. */
function PlaceArt({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 74 56"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {children}
    </svg>
  );
}

const laptop = (
  <>
    <rect x="14" y="6" width="46" height="30" rx="3.5" />
    <path d="M6 42h62l-4 6H10z" fill="currentColor" stroke="none" opacity={0.9} />
  </>
);

const PLACE_ART: Record<VoicePlace, ReactNode> = {
  // A laptop holding a padlock: it stays here.
  computer: (
    <>
      {laptop}
      <rect x="30" y="20" width="14" height="10" rx="2" />
      <path d="M33 20v-3a4 4 0 0 1 8 0v3" />
    </>
  ),
  online: (
    <path d="M22 44h32a11 11 0 0 0 1.500-21.900A15 15 0 0 0 26.500 19.500 12.500 12.500 0 0 0 22 44z" />
  ),
  // A laptop you go into, as on Connect device.
  remote: (
    <>
      {laptop}
      <path d="M30 21h14m-5-5 5 5-5 5" strokeWidth={2.2} />
    </>
  ),
};

/**
 * One place to do the speech work. The picture and words are one button; `footer` sits under it
 * for a control of its own, such as a model download.
 */
export function VoiceTile({
  place,
  title,
  line,
  pressed,
  lock,
  onPress,
  footer,
}: {
  place: VoicePlace;
  title: string;
  line: string;
  pressed: boolean;
  /** Why this tile can't be chosen; shown in place of `line`. */
  lock?: string | undefined;
  onPress: () => void;
  footer?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-xl border border-border/70 bg-background/40 transition-colors",
        pressed ? "border-primary bg-primary/8" : lock === undefined && "hover:border-border",
      )}
    >
      <button
        type="button"
        aria-pressed={pressed}
        disabled={lock !== undefined}
        onClick={onPress}
        className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-2 pt-4 pb-3 text-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      >
        <PlaceArt
          className={cn("mb-1 h-11 w-14", pressed ? "text-primary" : "text-muted-foreground")}
        >
          {PLACE_ART[place]}
        </PlaceArt>
        <span className="max-w-full text-sm font-medium leading-5 text-foreground [overflow-wrap:anywhere]">
          {title}
        </span>
        <span className="text-xs leading-4 text-muted-foreground">{lock ?? line}</span>
      </button>
      {footer ? <div className="flex justify-center px-2 pb-3">{footer}</div> : null}
    </div>
  );
}

/** The tiles of one card, then whatever the chosen place still needs. */
export function VoiceTiles({
  label,
  children,
  detail,
}: {
  label: string;
  children: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <div className="px-3 py-3 sm:px-4">
      <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-2">
        {children}
      </div>
      {detail}
    </div>
  );
}

/** The model this computer needs for a built-in voice: its size, a download and its progress. */
export function BuiltInModelDownload({
  environmentId,
  model,
  name,
  fallbackBytes,
  pick,
}: {
  environmentId: EnvironmentId | null;
  model: VoiceModelKey;
  /** Names the model for screen readers. */
  name: string;
  /** The size shown before the environment has read the manifest. */
  fallbackBytes: number;
  pick: (
    state: NonNullable<ReturnType<typeof useVoiceModels>["state"]>,
  ) => VoiceModelDownloadState | undefined;
}) {
  const gt = useGT();
  const formatSize = useSpeechModelSizeFormatter();
  const { state } = useVoiceModels(environmentId);
  const download = useAtomCommand(voiceModelEnvironment.download, { reportFailure: false });
  const cancel = useAtomCommand(voiceModelEnvironment.cancel, { reportFailure: false });
  const [error, setError] = useState<string | null>(null);
  const current = state ? pick(state) : undefined;
  if (environmentId === null || current === undefined) return null;
  const run = async <A, E>(request: () => Promise<AtomCommandResult<A, E>>) => {
    setError(null);
    const result = await request();
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(failure instanceof Error ? failure.message : gt`That didn’t work. Try again.`);
    }
  };
  const target = { environmentId, input: { tier: model } };
  const total = current.totalBytes ?? fallbackBytes;
  if (current.phase === "ready")
    return <p className="text-2xs text-muted-foreground">{gt`Ready`}</p>;
  if (current.phase === "downloading") {
    const percent = Math.min(100, Math.round((current.downloadedBytes / total) * 100));
    return (
      <div className="flex w-full items-center gap-1.5">
        <div
          role="progressbar"
          aria-label={gt`${{ name }} download`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted forced-colors:border"
        >
          <div
            className="h-full bg-primary transition-[width] duration-200 forced-colors:bg-[Highlight]"
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="text-2xs tabular-nums text-muted-foreground">{percent}%</span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={gt`Cancel ${{ name }} download`}
          onClick={() => void run(() => cancel(target))}
        >
          <XIcon />
        </Button>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <Button
        type="button"
        size="xs"
        variant="outline"
        aria-label={gt`Download ${{ name }}, ${{ size: formatSize(total) }}`}
        onClick={() => void run(() => download(target))}
      >
        <DownloadIcon />
        {current.phase === "failed" ? gt`Try again` : formatSize(total)}
      </Button>
      {(error ?? (current.phase === "failed" ? current.message : null)) ? (
        <p role="alert" className="text-center text-2xs text-destructive">
          {error ?? current.message}
        </p>
      ) : null}
    </div>
  );
}

/** A card's one action: try what the tiles above chose. `children` shows what came back. */
export function VoiceTryIt({
  label,
  activeLabel,
  active,
  disabled,
  onPress,
  icon,
  children,
}: {
  label: string;
  activeLabel: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  icon: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 sm:px-4">
      <Button
        type="button"
        size="sm"
        variant={active ? "secondary" : "outline"}
        disabled={disabled}
        onClick={onPress}
      >
        {icon}
        {active ? activeLabel : label}
      </Button>
      <div className="min-w-0 flex-1 text-sm">{children}</div>
    </div>
  );
}
