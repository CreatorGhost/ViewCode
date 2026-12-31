import { type M, mSource, msg, plural, part } from "gt-react";

/**
 * ViewCode: what happens to a file that is too large to upload. Its path is only useful to an
 * agent on this computer, and only the desktop app can read a path at all.
 */
export type OversizedFileRoute =
  | "upload"
  | "path"
  | "other-computer"
  | "browser"
  /** The desktop app on its own machine, but the file has no disk path (a pasted blob). */
  | "no-path";

export interface OversizedFilePlace {
  readonly isDesktopApp: boolean;
  readonly environmentOnThisComputer: boolean;
  /** The label of the thread's environment, for naming the other computer. */
  readonly environmentName: string | null;
}

export function oversizedFileRoute(input: {
  readonly sizeBytes: number;
  readonly limitBytes: number;
  readonly isDesktopApp: boolean;
  readonly environmentOnThisComputer: boolean;
  readonly hasPath: boolean;
}): OversizedFileRoute {
  if (input.sizeBytes <= input.limitBytes) return "upload";
  if (!input.isDesktopApp) return "browser";
  if (!input.environmentOnThisComputer) return "other-computer";
  return input.hasPath ? "path" : "no-path";
}

const KIB = 1024;
const sizeFormats = new Map<string | undefined, Intl.NumberFormat>();

/** "7.2 GB", "50 MB": unlike the attachment strip's sizes, these reach gigabytes. */
export function formatLargeFileSize(
  sizeBytes: number,
  resolve: M = mSource,
  locale?: string,
): string {
  let format = sizeFormats.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, useGrouping: false });
    sizeFormats.set(locale, format);
  }
  // Pick the unit after rounding, so 1023.99 MB reads "1 GB", not "1024 MB".
  const megabytes = Number((sizeBytes / (KIB * KIB)).toFixed(1));
  if (megabytes >= KIB) {
    return resolve(msg`${{ size: format.format(sizeBytes / (KIB * KIB * KIB)) }} GB`);
  }
  if (megabytes >= 1) return resolve(msg`${{ size: format.format(megabytes) }} MB`);
  return resolve(msg`${{ size: format.format(Math.max(1, Math.ceil(sizeBytes / KIB))) }} KB`);
}

/**
 * Follows a path chip in the prompt, where the agent reads it, so it stays English. Only files
 * past the usual upload size get one: it tells the agent not to read the whole file at once.
 */
export function largeFilePathNote(sizeBytes: number, noteAboveBytes: number): string | null {
  return sizeBytes > noteAboveBytes ? `(${formatLargeFileSize(sizeBytes, mSource, "en")})` : null;
}

export interface OversizedFile {
  readonly name: string;
  readonly sizeBytes: number;
  readonly limitBytes: number;
}

/**
 * One line for the files a drop could not take: why, and what works instead. Null where the
 * route has nothing to add to the plain size message ("no-path").
 */
export function oversizedFilesMessage(
  files: ReadonlyArray<OversizedFile>,
  place: OversizedFilePlace,
  resolve: M = mSource,
  locale?: string,
): string | null {
  const [first] = files;
  if (!first) return null;
  const route = oversizedFileRoute({
    sizeBytes: first.sizeBytes,
    limitBytes: first.limitBytes,
    isDesktopApp: place.isDesktopApp,
    environmentOnThisComputer: place.environmentOnThisComputer,
    hasPath: false,
  });
  if (route !== "browser" && route !== "other-computer") return null;
  // Files with different limits (an image beside a video) each get their own line.
  if (files.some((file) => file.limitBytes !== first.limitBytes)) {
    return files
      .map((file) => oversizedFilesMessage([file], place, resolve, locale))
      .filter((line) => line !== null)
      .join("\n");
  }
  const limit = formatLargeFileSize(first.limitBytes, resolve, locale);
  const size = formatLargeFileSize(first.sizeBytes, resolve, locale);
  const { name } = first;
  const count = files.length;
  const names = files
    .map((file) => `${file.name} (${formatLargeFileSize(file.sizeBytes, resolve, locale)})`)
    .join(", ");
  if (route === "browser") {
    return count === 1
      ? resolve(
          msg`${{ name }} is ${{ size }}, over the ${{ limit }} upload limit. Browsers hide file paths; use the desktop app on the computer that has the file, or type its path.`,
        )
      : resolve(
          msg`${plural(
            { count },
            {
              one: part`${{ count }} file is over the ${{ limit }} upload limit: ${{ names }}. Browsers hide file paths; use the desktop app on the computer that has the files, or type their paths.`,
              other: part`${{ count }} files are over the ${{ limit }} upload limit: ${{ names }}. Browsers hide file paths; use the desktop app on the computer that has the files, or type their paths.`,
            },
          )}`,
        );
  }
  const computer = place.environmentName?.trim() || null;
  if (count === 1) {
    return computer === null
      ? resolve(
          msg`${{ name }} is ${{ size }}, over the ${{ limit }} upload limit. It is on this computer, not on the one this chat runs on, so the agent there cannot open it. Copy it to that computer, or use a chat that runs here.`,
        )
      : resolve(
          msg`${{ name }} is ${{ size }}, over the ${{ limit }} upload limit. It is on this computer, not on ${{ computer }}, so the agent there cannot open it. Copy it to that computer, or use a chat that runs here.`,
        );
  }
  return computer === null
    ? resolve(
        msg`${plural(
          { count },
          {
            one: part`${{ count }} file is over the ${{ limit }} upload limit: ${{ names }}. It is on this computer, not on the one this chat runs on, so the agent there cannot open it. Copy it to that computer, or use a chat that runs here.`,
            other: part`${{ count }} files are over the ${{ limit }} upload limit: ${{ names }}. They are on this computer, not on the one this chat runs on, so the agent there cannot open them. Copy them to that computer, or use a chat that runs here.`,
          },
        )}`,
      )
    : resolve(
        msg`${plural(
          { count },
          {
            one: part`${{ count }} file is over the ${{ limit }} upload limit: ${{ names }}. It is on this computer, not on ${{ computer }}, so the agent there cannot open it. Copy it to that computer, or use a chat that runs here.`,
            other: part`${{ count }} files are over the ${{ limit }} upload limit: ${{ names }}. They are on this computer, not on ${{ computer }}, so the agent there cannot open them. Copy them to that computer, or use a chat that runs here.`,
          },
        )}`,
      );
}
