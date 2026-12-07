import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeVM from "node:vm";

import { assert, describe, it } from "vite-plus/test";

import { makeLocalEnvironmentScript, makeLocalLauncherScript } from "./electron-launcher.mjs";

// Supply inert imports so the real startup runs without launching Electron or signalling processes.
async function runDevElectronStartup({
  desktopDir = "/repo/apps/desktop",
  spawnSync,
  spawn,
  ...context
}) {
  const source = NodeFS.readFileSync(new URL("./dev-electron.mjs", import.meta.url), "utf8");
  await NodeVM.runInNewContext(
    `(async () => { ${source.replace(/^import\s[\s\S]*?;\n/gm, "")} })()`,
    {
      NodeChildProcess: {
        execFileSync: () => undefined,
        spawnSync: spawnSync ?? (() => undefined),
        spawn: spawn ?? (() => new NodeEvents.EventEmitter()),
      },
      NodeFS: { watch: () => ({ close: () => undefined }) },
      NodeOS: { platform: () => "linux" },
      NodePath,
      desktopDir,
      resolveDevProtocolClient: () => null,
      resolveElectronLaunchCommand: (args) => ({ electronPath: "electron", args }),
      waitForResources: async () => undefined,
      URL,
      ...makeFakeClock(),
      process: {
        env: { VITE_DEV_SERVER_URL: "http://localhost:1234" },
        execPath: "node",
        ppid: 1,
        once: () => undefined,
      },
      ...context,
    },
  );
}

async function startupCleanupPattern(desktopDir) {
  let pattern;
  await runDevElectronStartup({
    desktopDir,
    spawnSync: (command, args) => {
      if (command === "pkill" && args.includes("-f")) pattern = args.at(-1);
    },
  });
  assert.isString(pattern);
  return pattern;
}

function makeFakeClock() {
  let now = 0;
  let timers = [];
  const schedule = (callback, delay, repeat) => {
    const timer = { callback, due: now + (delay ?? 0), repeat: repeat ? (delay ?? 0) : null };
    timer.handle = { unref: () => timer.handle, ref: () => timer.handle };
    timers.push(timer);
    return timer.handle;
  };
  const clear = (handle) => {
    timers = timers.filter((timer) => timer.handle !== handle);
  };
  const flushMicrotasks = async () => {
    for (let index = 0; index < 50; index += 1) await Promise.resolve();
  };
  return {
    setTimeout: (callback, delay) => schedule(callback, delay, false),
    setInterval: (callback, delay) => schedule(callback, delay, true),
    clearTimeout: clear,
    clearInterval: clear,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flushMicrotasks();
        const next = timers
          .filter((timer) => timer.due <= end)
          .toSorted((a, b) => a.due - b.due)[0];
        if (!next) break;
        now = next.due;
        if (next.repeat === null) clear(next.handle);
        else next.due = now + Math.max(next.repeat, 1);
        next.callback();
      }
      now = end;
      await flushMicrotasks();
    },
  };
}

it
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Native pgrep is unavailable on Windows.
  .skipIf(NodeOS.platform() === "win32")
  .each([
    "/tmp/t3-feature.one/apps/desktop",
    "/tmp/t3-feature.one [two](three)+?^${four}|back\\slash*/apps/desktop",
  ])("dev cleanup matches only the literal root argument: %s", async (desktopDir) => {
  const pattern = await startupCleanupPattern(desktopDir);
  const flag = `--t3code-dev-root=${desktopDir}`;
  const argvCases = [
    [flag],
    [flag, "main.cjs"],
    [flag.replace(".one", "Xone")],
    [`${flag}-two`],
    [`prefix${flag}`],
    [`--t3code-dev-root=/other${desktopDir}`],
  ];
  const children = [];
  try {
    for (const args of argvCases) {
      const child = NodeChildProcess.spawn(
        process.execPath,
        ["-e", "process.send('ready'); setInterval(() => {}, 1000)", "--", ...args],
        { stdio: ["ignore", "ignore", "inherit", "ipc"] },
      );
      children.push(child);
      await Promise.race([
        NodeEvents.once(child, "message"),
        NodeEvents.once(child, "exit").then(() => {
          throw new Error("Fixture exited before readiness");
        }),
      ]);
    }
    // Use the native ERE engine, but never execute the launcher's signal-producing command.
    const result = NodeChildProcess.spawnSync(
      "pgrep",
      ["-P", String(process.pid), "-f", "--", pattern],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    const matches = result.stdout.trim().split(/\s+/).map(Number);
    assert.sameMembers(
      matches,
      children.slice(0, 2).map((child) => child.pid),
    );
  } finally {
    await Promise.all(
      children.map(async (child) => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const exited = NodeEvents.once(child, "exit");
        child.kill("SIGTERM");
        await exited;
      }),
    );
  }
});

// ViewCode: a packaged-style local launcher relaunches without the original CLI arguments.
describe("electron local launcher", () => {
  it.each([{ args: [] }, { args: ["t3code://callback?value=with spaces"] }])(
    "boots a local non-dev relaunch without needing the original CLI arguments: $args",
    ({ args }) => {
      const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "viewcode-relaunch-"));
      try {
        const capture = NodePath.join(directory, "capture.cjs");
        NodeFS.writeFileSync(
          capture,
          "process.stdout.write(JSON.stringify({ args: process.argv.slice(2), home: process.env.T3CODE_HOME }));",
        );
        const fakeElectron = NodePath.join(directory, "fake Electron");
        NodeFS.writeFileSync(
          fakeElectron,
          `#!/bin/sh\nexec '${process.execPath}' '${capture}' "$@"\n`,
          { mode: 0o755 },
        );
        const environmentFilePath = NodePath.join(directory, "alpha-environment.sh");
        const isolatedHome = NodePath.join(directory, "isolated home");
        NodeFS.writeFileSync(
          environmentFilePath,
          makeLocalEnvironmentScript(
            {
              T3CODE_HOME: isolatedHome,
              VITE_DEV_SERVER_URL: "http://stale-dev-origin.invalid",
            },
            false,
          ),
        );
        const mainEntryPath = NodePath.join(directory, "app's main.cjs");
        const script = makeLocalLauncherScript({
          electronBinaryPath: fakeElectron,
          mainEntryPath,
          desktopRoot: directory,
          environmentFilePath,
          development: false,
        });
        const launcher = NodePath.join(directory, "launcher");
        NodeFS.writeFileSync(launcher, script);
        const run = (env) =>
          JSON.parse(
            NodeChildProcess.execFileSync("/bin/sh", [launcher, ...args], {
              env,
              encoding: "utf8",
            }),
          );
        assert.deepEqual(run({}), { args: [mainEntryPath, ...args], home: isolatedHome });
        assert.deepEqual(run({ T3CODE_HOME: "/live/home" }), {
          args: [mainEntryPath, ...args],
          home: "/live/home",
        });
        assert.notInclude(script, "--t3code-dev-root");
        assert.notInclude(NodeFS.readFileSync(environmentFilePath, "utf8"), "VITE_DEV_SERVER_URL");
      } finally {
        NodeFS.rmSync(directory, { recursive: true, force: true });
      }
    },
  );
});
