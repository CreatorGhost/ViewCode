import { useEffect } from "react";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_SEND_TURN_MAX_DIRECT_FILE_BYTES } from "@t3tools/contracts/chatAttachment";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";
import { type ComposerFileAttachment, composerTargetKey } from "../../composerDraftStore";
import { useComposerAttachmentIntake } from "./useComposerAttachmentIntake";

// ViewCode guard: a file too large to upload goes in as its path when the agent shares this
// disk, and is otherwise refused with one line that says why and what works.

type IntakeInput = Parameters<typeof useComposerAttachmentIntake>[0];
type Intake = ReturnType<typeof useComposerAttachmentIntake>;

function Harness({ input, ready }: { input: IntakeInput; ready: (value: Intake) => void }) {
  const intake = useComposerAttachmentIntake(input);
  useEffect(() => ready(intake));
  return null;
}

const GIB = 1024 * 1024 * 1024;
// No multi-gigabyte bytes: only the size the browser would report.
const sized = (name: string, type: string, sizeBytes: number) =>
  Object.defineProperty(new File(["x"], name, { type }), "size", { value: sizeBytes });

async function mountIntake(overrides: Partial<IntakeInput>) {
  const threadId = ThreadId.make("thread");
  const target = scopeThreadRef(EnvironmentId.make("oversized-intake"), threadId);
  const setThreadError = vi.fn();
  const stored: ComposerFileAttachment[] = [];
  let intake!: Intake;
  const screen = await render(
    <Harness
      input={{
        isPasteAsTextShortcutTaken: () => false,
        activeThreadId: threadId,
        activePendingProgress: null,
        activePendingIsResponding: false,
        pendingUserInputs: [],
        supportsQuestionAttachments: true,
        isLiteralPendingAnswer: false,
        projectSelectionRequired: false,
        questionAttachmentTarget: null,
        attachmentTargetKey: composerTargetKey(target),
        attachmentDraftTarget: target,
        fileStagingLimit: PROVIDER_SEND_TURN_MAX_DIRECT_FILE_BYTES,
        indirectUploadRoute: null,
        promptRef: { current: "" },
        composerImagesRef: { current: [] },
        composerFilesRef: { current: [] },
        composerEditorRef: { current: null },
        isRevertingCheckpointRef: { current: false },
        setThreadError,
        countReservedAttachments: () => stored.length,
        addComposerImage: () => [],
        addComposerImagesToDraft: () => [],
        addComposerFilesToDraft: (files) => {
          stored.push(...files);
          const ids = files.map((file) => file.id);
          return { addedIds: ids, committedIds: ids };
        },
        removeComposerImageFromDraft: () => {},
        insertAttachmentReferences: () => true,
        ...overrides,
      }}
      ready={(value) => {
        intake = value;
      }}
    />,
  );
  return { intake, setThreadError, stored, threadId, screen };
}

it("puts a 7 GB file and an image too large to compress in by path, with no upload", async () => {
  const insertLocalAttachmentPaths = vi.fn(() => true);
  const { intake, setThreadError, stored, threadId, screen } = await mountIntake({
    // What ChatComposer passes on the desktop app when the environment runs on this computer.
    resolveLocalAttachmentPath: (file, isImage) => (isImage ? null : `/data/${file.name}`),
    insertLocalAttachmentPaths,
  });
  await using _screen = screen;
  await act(() =>
    intake.addComposerAttachments([
      sized("dataset.parquet", "application/octet-stream", 7.2 * GIB),
      sized("scan.png", "image/png", 3 * GIB),
      sized("notes.txt", "text/plain", 10),
    ]),
  );
  expect(insertLocalAttachmentPaths).toHaveBeenCalledWith(
    ["/data/dataset.parquet", "/data/scan.png", "/data/notes.txt"],
    expect.objectContaining({ notes: ["(7.2 GB)", "(3 GB)", null] }),
  );
  expect(stored).toEqual([]);
  expect(setThreadError).toHaveBeenLastCalledWith(threadId, null);
});

it("uploads the small files and refuses the large ones in one line", async () => {
  const { intake, setThreadError, stored, threadId, screen } = await mountIntake({
    oversizedFilePlace: () => ({
      isDesktopApp: true,
      environmentOnThisComputer: false,
      environmentName: "Build box",
    }),
  });
  await using _screen = screen;
  await act(() =>
    intake.addComposerAttachments([
      sized("dataset.parquet", "application/octet-stream", 7.2 * GIB),
      sized("notes.txt", "text/plain", 10),
      sized("movie.mkv", "video/x-matroska", 5 * GIB),
    ]),
  );
  expect(stored.map((file) => file.name)).toEqual(["notes.txt"]);
  expect(setThreadError).toHaveBeenLastCalledWith(
    threadId,
    "2 files are over the 2 GB upload limit: dataset.parquet (7.2 GB), movie.mkv (5 GB). They are on this computer, not on Build box, so the agent there cannot open them. Copy them to that computer, or use a chat that runs here.",
  );
});

it("tells a browser tab that it cannot see the file's path", async () => {
  const { intake, setThreadError, threadId, screen } = await mountIntake({
    oversizedFilePlace: () => ({
      isDesktopApp: false,
      environmentOnThisComputer: true,
      environmentName: null,
    }),
  });
  await using _screen = screen;
  await act(() =>
    intake.addComposerAttachments([
      sized("dataset.parquet", "application/octet-stream", 7.2 * GIB),
    ]),
  );
  expect(setThreadError).toHaveBeenLastCalledWith(
    threadId,
    "dataset.parquet is 7.2 GB, over the 2 GB upload limit. Browsers hide file paths; use the desktop app on the computer that has the file, or type its path.",
  );
});
