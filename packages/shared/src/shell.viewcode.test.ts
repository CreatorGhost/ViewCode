import { describe, expect, it } from "vite-plus/test";

import * as HostProcess from "./HostProcess.ts";
import { readEnvironmentFromLoginShellAsync } from "./shell.ts";

// ViewCode guard: the server re-reads the login shell's PATH while it is serving,
// when a provider's command is not found. The startup reader is synchronous and
// would freeze every connected client for as long as the shell takes.

const runsPosixShell = HostProcess.Platform.defaultValue() !== "win32";

describe.skipIf(!runsPosixShell)("readEnvironmentFromLoginShellAsync", () => {
  it("reads the named variables from the shell", async () => {
    const environment = await readEnvironmentFromLoginShellAsync(
      "/bin/sh",
      ["PATH", "T3CODE_UNSET_FOR_TEST"],
      { timeoutMs: 10_000 },
    );
    // A login shell may rebuild PATH from its profile, so only its shape is known.
    expect(environment.PATH).toMatch(/(^|:)\/(usr\/)?bin(:|$)/);
    expect(environment).not.toHaveProperty("T3CODE_UNSET_FOR_TEST");
  });

  it("rejects when the shell cannot be started", async () => {
    await expect(
      readEnvironmentFromLoginShellAsync("/nonexistent/shell", ["PATH"], { timeoutMs: 10_000 }),
    ).rejects.toThrow();
  });

  it("stops waiting when aborted", async () => {
    const controller = new AbortController();
    const pending = readEnvironmentFromLoginShellAsync("/bin/sh", ["PATH"], {
      timeoutMs: 10_000,
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toThrow();
  });
});
