import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { toggleSettingsEnvironment } from "./settings-environment-filter.logic";

const first = "first" as EnvironmentId;
const second = "second" as EnvironmentId;
const connected = [{ environmentId: first }, { environmentId: second }];

describe("settings environment filter", () => {
  it("starts with all connected environments and can narrow to either or neither", () => {
    const onlySecond = toggleSettingsEnvironment(null, connected, second);
    expect([...onlySecond!]).toEqual([second]);

    const none = toggleSettingsEnvironment(onlySecond, connected, second);
    expect([...none!]).toEqual([]);

    const onlyFirst = toggleSettingsEnvironment(none, connected, first);
    expect([...onlyFirst!]).toEqual([first]);

    expect(toggleSettingsEnvironment(onlyFirst, connected, second)).toBeNull();
  });
});
