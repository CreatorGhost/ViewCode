// oxlint-disable effecttsgo/node-builtin-import -- osx-sign calls `ignore` synchronously.
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";

import { sign as signApplication, type SignOptions } from "@electron/osx-sign";

// The bundled standalone server (resources/t3-server/t3) is a Node, not an
// Electron helper: it gets the entitlements its own CLI release is signed with.
const BUNDLED_SERVER_EXECUTABLE_SUFFIX = "/Contents/Resources/t3-server/t3";
const CLI_ENTITLEMENTS = NodeURL.fileURLToPath(
  new URL("../apps/server/resources/cli-entitlements.plist", import.meta.url),
);

const DATA_DIRECTORIES = [
  "/Contents/Resources/server-compile-cache/",
  "/Contents/Resources/app.asar.unpacked/apps/server/dist/client/assets/",
];

// Thin and universal Mach-O magic numbers in either byte order.
const MACH_O_MAGICS = new Set([
  0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe, 0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca,
]);

function isMachO(file: string): boolean {
  const descriptor = NodeFS.openSync(file, "r");
  try {
    const magic = Buffer.alloc(4);
    return (
      NodeFS.readSync(descriptor, magic, 0, 4, 0) === 4 && MACH_O_MAGICS.has(magic.readUInt32BE())
    );
  } finally {
    NodeFS.closeSync(descriptor);
  }
}

// osx-sign gives every binary-looking file its own timestamped signature. The app's signature
// already seals its resources, so hundreds of data files only cost about 35s per build.
function isSealedDataFile(file: string): boolean {
  return DATA_DIRECTORIES.some((directory) => file.includes(directory)) && !isMachO(file);
}

export default async function sign(options: SignOptions): Promise<void> {
  const { ignore, optionsForFile } = options;
  await signApplication({
    ...options,
    batchCodesignCalls: true,
    optionsForFile: (filePath, fileOptions) => {
      const base = optionsForFile?.(filePath, fileOptions) ?? {};
      return filePath.endsWith(BUNDLED_SERVER_EXECUTABLE_SUFFIX)
        ? { ...base, entitlements: CLI_ENTITLEMENTS }
        : base;
    },
    ignore: (file) =>
      isSealedDataFile(file) ||
      (typeof ignore === "function"
        ? ignore(file)
        : [ignore ?? []].flat().some((pattern) => file.match(pattern) !== null)),
  });
}
