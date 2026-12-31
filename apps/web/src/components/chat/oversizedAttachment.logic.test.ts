import { describe, expect, it } from "vite-plus/test";

import {
  formatLargeFileSize,
  largeFilePathNote,
  oversizedFileRoute,
  oversizedFilesMessage,
} from "./oversizedAttachment.logic";

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;
const limitBytes = 2 * GIB;
const big = { name: "dataset.parquet", sizeBytes: 7.2 * GIB, limitBytes };

describe("oversizedFileRoute", () => {
  it.each([
    ["a small file uploads", 10 * MIB, true, true, true, "upload"],
    ["a small file uploads from a browser too", 10 * MIB, false, false, false, "upload"],
    ["desktop, environment here, path known", 7 * GIB, true, true, true, "path"],
    ["desktop, environment here, no path (a pasted blob)", 7 * GIB, true, true, false, "no-path"],
    ["desktop, environment on another computer", 7 * GIB, true, false, true, "other-computer"],
    ["a browser tab, even beside its own server", 7 * GIB, false, true, false, "browser"],
    ["a browser tab on a remote environment", 7 * GIB, false, false, false, "browser"],
  ] as const)("%s", (_, sizeBytes, isDesktopApp, environmentOnThisComputer, hasPath, route) => {
    expect(
      oversizedFileRoute({
        sizeBytes,
        limitBytes,
        isDesktopApp,
        environmentOnThisComputer,
        hasPath,
      }),
    ).toBe(route);
  });
});

describe("formatLargeFileSize", () => {
  it("reaches gigabytes and drops a trailing zero", () => {
    expect(formatLargeFileSize(7.2 * GIB, undefined, "en")).toBe("7.2 GB");
    expect(formatLargeFileSize(2 * GIB, undefined, "en")).toBe("2 GB");
    expect(formatLargeFileSize(50 * MIB, undefined, "en")).toBe("50 MB");
    expect(formatLargeFileSize(GIB - 1, undefined, "en")).toBe("1 GB");
    expect(formatLargeFileSize(300, undefined, "en")).toBe("1 KB");
  });
});

describe("largeFilePathNote", () => {
  it("gives the agent the size of a file too large to read whole", () => {
    expect(largeFilePathNote(7.2 * GIB, 50 * MIB)).toBe("(7.2 GB)");
    expect(largeFilePathNote(50 * MIB, 50 * MIB)).toBeNull();
  });
});

describe("oversizedFilesMessage", () => {
  const desktopRemote = {
    isDesktopApp: true,
    environmentOnThisComputer: false,
    environmentName: "Build box",
  };
  const browser = { isDesktopApp: false, environmentOnThisComputer: true, environmentName: null };

  it("names the other computer and what works", () => {
    expect(oversizedFilesMessage([big], desktopRemote, undefined, "en")).toBe(
      "dataset.parquet is 7.2 GB, over the 2 GB upload limit. It is on this computer, not on Build box, so the agent there cannot open it. Copy it to that computer, or use a chat that runs here.",
    );
  });

  it("tells a browser tab why it has no path", () => {
    expect(oversizedFilesMessage([big], browser, undefined, "en")).toBe(
      "dataset.parquet is 7.2 GB, over the 2 GB upload limit. Browsers hide file paths; use the desktop app on the computer that has the file, or type its path.",
    );
  });

  it("combines several refused files into one line", () => {
    const message = oversizedFilesMessage(
      [big, { name: "movie.mkv", sizeBytes: 5 * GIB, limitBytes }],
      browser,
      undefined,
      "en",
    );
    expect(message).toContain("2 files are over the 2 GB upload limit");
    expect(message).toContain("dataset.parquet (7.2 GB), movie.mkv (5 GB)");
    expect(message).not.toContain("\n");
  });

  it("never shows a path", () => {
    expect(oversizedFilesMessage([big], desktopRemote, undefined, "en")).not.toContain("/");
  });

  it("leaves the plain size message where neither reason applies", () => {
    expect(
      oversizedFilesMessage(
        [big],
        { isDesktopApp: true, environmentOnThisComputer: true, environmentName: null },
        undefined,
        "en",
      ),
    ).toBeNull();
  });
});
