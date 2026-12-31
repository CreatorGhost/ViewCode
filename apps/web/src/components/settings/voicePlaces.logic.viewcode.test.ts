import { describe, expect, it } from "vite-plus/test";

import { resolveListenPlace, resolveTalkPlace } from "./voicePlaces.logic";

const talk = (input: Partial<Parameters<typeof resolveTalkPlace>[0]>) =>
  resolveTalkPlace({
    builtIn: false,
    cloud: false,
    onThisComputer: false,
    environment: false,
    ...input,
  });

describe("Voice settings tiles", () => {
  it("shows built-in dictation as this computer whatever voice input is set to", () => {
    // The built-in model owns the composer's microphone while it is on.
    expect(talk({ builtIn: true, cloud: true, environment: true })).toBe("computer");
  });

  it("names where voice input sends audio once built-in dictation is off", () => {
    expect(talk({ cloud: true, environment: true })).toBe("online");
    expect(talk({ onThisComputer: true, environment: true })).toBe("computer");
    expect(talk({ environment: true })).toBe("remote");
    expect(talk({})).toBeNull();
  });

  it("keeps read aloud on this computer until a service or another computer is chosen", () => {
    expect(resolveListenPlace("off", false)).toBe("computer");
    expect(resolveListenPlace("system", false)).toBe("computer");
    expect(resolveListenPlace("elevenlabs", true)).toBe("online");
    expect(resolveListenPlace("local", false)).toBe("remote");
    expect(resolveListenPlace("local", true)).toBe("computer");
  });
});
