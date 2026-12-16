// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import { sign } from "@electron/osx-sign";

interface AfterPackContext {
  readonly appOutDir: string;
  readonly electronPlatformName: string;
  readonly packager: {
    readonly appInfo: { readonly productFilename: string };
    readonly config: { readonly electronFuses?: unknown };
    generateFuseConfig(fuses: unknown): Promise<unknown>;
    addElectronFuses(context: AfterPackContext, fuseConfig: unknown): Promise<unknown>;
  };
}

const prepareServerCompileCache: (context: AfterPackContext) => Promise<void> =
  NodeModule.createRequire(import.meta.url)("./prepare-server-compile-cache.cjs");

/**
 * Signs a local macOS build with a fixed self-signed identity instead of ad hoc. macOS keys
 * Accessibility and Screen Recording to the signature, so a stable one keeps those grants
 * across rebuilds. electron-builder only accepts trusted identities, so it skips signing
 * (identity: null) and this hook signs before the DMG is made.
 */
export default async function afterPack(context: AfterPackContext): Promise<void> {
  await prepareServerCompileCache(context);
  const identity = process.env.VIEWCODE_MAC_LOCAL_SIGN_IDENTITY?.trim();
  if (context.electronPlatformName !== "darwin" || !identity) return;
  const app = NodePath.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  // electron-builder flips the fuses after this hook, which would void a signature made here.
  // Flip them first with its own config; its later flip then writes the same bytes.
  const { electronFuses } = context.packager.config;
  if (electronFuses != null) {
    await context.packager.addElectronFuses(
      context,
      await context.packager.generateFuseConfig(electronFuses),
    );
  }
  await sign({
    app,
    identity,
    identityValidation: false,
    platform: "darwin",
    preAutoEntitlements: false,
    // A self-signed identity has no Team ID, so library validation would reject Electron's frameworks.
    optionsForFile: () => ({ hardenedRuntime: false }),
  });
  console.log(`[mac-local-sign] Signed ${app} with "${identity}"`);
}
