import { describe, expect, it } from "vite-plus/test";

import { resolveAddProjectStart } from "./CommandPalette.logic";

// ViewCode guard: "Add project" used to open Connections settings whenever no
// environment was connected at that instant, such as while this computer's own
// server was still starting. It read as a wrong click.
describe("resolveAddProjectStart", () => {
  it("opens Connections settings only when no environment is saved", () => {
    expect(resolveAddProjectStart([])).toEqual({ kind: "connections" });
  });

  it("shows the environments and their status while none is connected", () => {
    expect(resolveAddProjectStart([{ environmentId: "local", isConnected: false }])).toEqual({
      kind: "pick-environment",
    });
  });

  it("goes straight to the one connected environment, ignoring unconnected ones", () => {
    expect(
      resolveAddProjectStart([
        { environmentId: "local", isConnected: true },
        { environmentId: "remote", isConnected: false },
      ]),
    ).toEqual({ kind: "environment", environmentId: "local" });
  });

  it("asks which environment when several are connected", () => {
    expect(
      resolveAddProjectStart([
        { environmentId: "local", isConnected: true },
        { environmentId: "remote", isConnected: true },
      ]),
    ).toEqual({ kind: "pick-environment" });
  });
});
