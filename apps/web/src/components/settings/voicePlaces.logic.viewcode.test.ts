import { describe, expect, it } from "vite-plus/test";

import {
  resolveListenPlace,
  resolveTalkPlace,
  tileAfterDestinationChoice,
} from "./voicePlaces.logic";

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

it("drops a pressed Online tile once Off or another destination is picked under More", () => {
  // The pressed tile outranks what is saved, so it stayed on "Online service" after picking Off.
  const pressed = "online";
  expect(tileAfterDestinationChoice(false) ?? talk({})).toBeNull();
  expect(tileAfterDestinationChoice(false) ?? resolveListenPlace("off", false)).toBe("computer");
  expect(tileAfterDestinationChoice(true) ?? resolveListenPlace("off", false)).toBe(pressed);
});
