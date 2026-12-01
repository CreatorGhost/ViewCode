import type { ServerProviderVersionAdvisory } from "@t3tools/contracts";

/**
 * What the version popover says for a provider that is not installed and that
 * the server can install. It has the shape of the update presentation, so the
 * same popover shows it; `null` leaves the popover to updates and compatibility.
 */
export function getProviderInstallPresentation(input: {
  readonly installed: boolean | undefined;
  readonly advisory: ServerProviderVersionAdvisory | undefined;
}): {
  readonly title: string;
  readonly detail: string;
  readonly updateCommand: string;
  readonly emphasis: "normal";
  readonly targetVersion: null;
} | null {
  const { advisory } = input;
  // `installed` is undefined until the server has reported; a missing version
  // alone can also mean a probe failed on an installed provider.
  if (input.installed !== false || !advisory?.canUpdate || !advisory.updateCommand) return null;
  return {
    title: "Not installed",
    detail: "Install it here, or run the command in a terminal yourself.",
    updateCommand: advisory.updateCommand,
    emphasis: "normal",
    targetVersion: null,
  };
}
