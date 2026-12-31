import type { VoicePlace } from "./VoiceTiles";

/**
 * Which "You talk" tile is in use. ViewCode's built-in dictation owns the composer's microphone
 * while it is on, so it wins over whatever voice input's destination says.
 */
export function resolveTalkPlace(input: {
  /** Built-in dictation is on and this browser can run it. */
  readonly builtIn: boolean;
  readonly cloud: boolean;
  /** Voice input stays on this machine: Apple Speech, or an environment running here. */
  readonly onThisComputer: boolean;
  /** Voice input goes to a chosen environment. */
  readonly environment: boolean;
}): VoicePlace | null {
  if (input.builtIn) return "computer";
  if (input.cloud) return "online";
  if (input.onThisComputer) return "computer";
  return input.environment ? "remote" : null;
}

/**
 * The tile to show after a choice made under More. A tile pressed without saving anything stays
 * shown on its own, so a destination picked elsewhere has to replace it: an online service keeps
 * its tile up while its key is asked for, anything else goes back to what is saved.
 */
export function tileAfterDestinationChoice(onlineService: boolean): VoicePlace | null {
  return onlineService ? "online" : null;
}

/**
 * Which "It talks" tile is in use. The reply's speaker button always reads on this computer;
 * a hosted provider or another computer's model adds the follow-along player.
 */
export function resolveListenPlace(provider: string, onThisComputer: boolean): VoicePlace {
  if (provider === "off" || provider === "system") return "computer";
  if (provider !== "local") return "online";
  return onThisComputer ? "computer" : "remote";
}
