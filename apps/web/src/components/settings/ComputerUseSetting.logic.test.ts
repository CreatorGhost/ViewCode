import { describe, expect, it } from "vite-plus/test";
import type { ComputerUseStatus } from "@t3tools/contracts/computerUse";

import {
  COMPUTER_USE_MODE_LABELS,
  computerUseMoreStartsOpen,
  describeComputerUseApprovals,
  describeComputerUseStatus,
  showsComputerUseApprovals,
} from "./ComputerUseSetting.logic";

const status = (overrides: Partial<ComputerUseStatus> = {}): ComputerUseStatus => ({
  mode: "control",
  platform: "darwin",
  driverAvailable: true,
  accessibility: "granted",
  ...overrides,
});

describe("describeComputerUseStatus", () => {
  it("is ready only when the driver runs and Accessibility is granted", () => {
    expect(describeComputerUseStatus(status()).ready).toBe(true);
    expect(describeComputerUseStatus(status({ accessibility: "unknown" })).ready).toBe(false);
  });

  it("explains where to grant Accessibility on macOS", () => {
    const result = describeComputerUseStatus(status({ accessibility: "denied" }));
    expect(result.ready).toBe(false);
    expect(result.message).toContain("System Settings → Privacy & Security → Accessibility");
  });

  it("prefers the server's reason when the driver is unavailable", () => {
    expect(
      describeComputerUseStatus(
        status({ driverAvailable: false, platform: "linux", reason: "No display server." }),
      ).message,
    ).toBe("No display server.");
    expect(
      describeComputerUseStatus(status({ driverAvailable: false, platform: "linux" })).message,
    ).toContain("linux");
  });

  it("does not send non-macOS users to System Settings", () => {
    expect(
      describeComputerUseStatus(status({ platform: "linux", accessibility: "denied" })).message,
    ).not.toContain("System Settings");
  });
});

describe("computer use approvals row", () => {
  it("shows only when agents can send input", () => {
    expect(showsComputerUseApprovals("control")).toBe(true);
    expect(showsComputerUseApprovals("observe")).toBe(false);
    expect(showsComputerUseApprovals("off")).toBe(false);
  });

  it("warns only when approvals are off", () => {
    expect(describeComputerUseApprovals("never")).toContain("Agents act without asking.");
    expect(describeComputerUseApprovals("thread")).not.toContain("without asking");
    expect(describeComputerUseApprovals("risky")).not.toContain("without asking");
  });
});

describe("computer use level tiles", () => {
  it("names each stored mode for what it lets agents do", () => {
    expect(COMPUTER_USE_MODE_LABELS).toEqual({
      off: "Off",
      observe: "Can look",
      control: "Can look and click",
    });
  });

  it("opens More only when a choice inside it was changed", () => {
    const defaults = { approvals: "thread", screen: "allow" } as const;
    const base = { mode: "control", ...defaults, defaults, mixed: false } as const;
    expect(computerUseMoreStartsOpen(base)).toBe(false);
    expect(computerUseMoreStartsOpen({ ...base, approvals: "never" })).toBe(true);
    expect(computerUseMoreStartsOpen({ ...base, screen: "ask" })).toBe(true);
    expect(computerUseMoreStartsOpen({ ...base, mixed: true })).toBe(true);
    // Looking sends no input, so a leftover approvals value has nothing to show.
    expect(computerUseMoreStartsOpen({ ...base, mode: "observe", approvals: "never" })).toBe(false);
  });
});
