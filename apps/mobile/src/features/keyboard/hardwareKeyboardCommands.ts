import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ThreadJumpKeybindingCommand } from "@t3tools/contracts/keybindings";
import { useEffect } from "react";

export type HardwareKeyboardCommand =
  | ThreadJumpKeybindingCommand
  | "commandPalette"
  | "paletteNext"
  | "palettePrevious"
  | "paletteDismiss"
  | "newTask"
  | "focusSearch"
  | "back"
  | "files"
  | "agents"
  | "terminal"
  | "review"
  | "copyThreadReference"
  | "toggleSidebar"
  | "cycleHost"
  | "arrangeThreads"
  // Native key capture reports the jump modifier held alone, and let go.
  | "threadJumpHold"
  | "threadJumpRelease";

type CommandHandler = (command: HardwareKeyboardCommand) => boolean | void;

const handlers = new Map<HardwareKeyboardCommand, Set<CommandHandler>>();
const registrationListeners = new Set<() => void>();
let registeredCommands: ReadonlySet<HardwareKeyboardCommand> = new Set();

// Handlers re-register on every render of their screen; only a change in commands is news.
function notifyRegistrationChange() {
  const next = new Set(handlers.keys());
  if (next.size === registeredCommands.size && [...next].every((c) => registeredCommands.has(c))) {
    return;
  }
  registeredCommands = next;
  registrationListeners.forEach((listener) => listener());
}

/**
 * Registers a context-specific hardware-keyboard action. The most recently mounted handler gets
 * the first chance to consume the command, allowing focused screens to override app defaults.
 */
export function useHardwareKeyboardCommand(
  command: HardwareKeyboardCommand | ReadonlyArray<HardwareKeyboardCommand>,
  handler: CommandHandler,
): void {
  useEffect(() => {
    const commands = typeof command === "string" ? [command] : command;
    for (const command of commands) {
      const commandHandlers = handlers.get(command) ?? new Set<CommandHandler>();
      commandHandlers.add(handler);
      handlers.set(command, commandHandlers);
    }
    notifyRegistrationChange();
    return () => {
      for (const command of commands) {
        const commandHandlers = handlers.get(command);
        commandHandlers?.delete(handler);
        if (commandHandlers?.size === 0) handlers.delete(command);
      }
      notifyRegistrationChange();
    };
  }, [command, handler]);
}

/** A snapshot that changes identity on every registration change, for `useSyncExternalStore`. */
export function getRegisteredHardwareKeyboardCommands(): ReadonlySet<HardwareKeyboardCommand> {
  return registeredCommands;
}

export function subscribeToHardwareKeyboardCommandRegistrations(listener: () => void): () => void {
  registrationListeners.add(listener);
  return () => registrationListeners.delete(listener);
}

export function dispatchHardwareKeyboardCommand(command: HardwareKeyboardCommand): boolean {
  const commandHandlers = handlers.get(command);
  if (!commandHandlers) return false;
  // `.reverse()` on a copy, not `.toReversed()`: Hermes has no ES2023 array methods.
  for (const handler of [...commandHandlers].reverse()) {
    if (handler(command) !== false) return true;
  }
  return false;
}

export function parseActiveThreadPath(pathname: string): {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
} | null {
  const match = /^\/threads\/([^/]+)\/([^/?]+)(?:[/?]|$)/.exec(pathname);
  if (!match?.[1] || !match[2]) return null;
  try {
    return {
      environmentId: EnvironmentId.make(decodeURIComponent(match[1])),
      threadId: ThreadId.make(decodeURIComponent(match[2])),
    };
  } catch {
    return null;
  }
}
