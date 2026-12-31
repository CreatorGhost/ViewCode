import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  browserMiniPlayerSource,
  selectThreadPreviewMiniPlayer,
  usePreviewMiniPlayerStore,
} from "./previewMiniPlayerStore";

const refA = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-A"));
const refB = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-B"));
const tabA = browserMiniPlayerSource("tab-a");
const tabB = browserMiniPlayerSource("tab-b");

beforeEach(() => {
  usePreviewMiniPlayerStore.setState({ byThreadKey: {}, dismissedThreadKeys: {} });
});

describe("previewMiniPlayerStore", () => {
  it("keeps a closed player closed when an agent uses the browser again", () => {
    const store = () => usePreviewMiniPlayerStore.getState();
    expect(store().autoOpen(refA, tabA)).toBe(true);
    store().dismiss(refA);

    expect(store().autoOpen(refA, tabA)).toBe(false);
    expect(store().autoOpen(refA, tabB)).toBe(false);
    expect(selectThreadPreviewMiniPlayer(store().byThreadKey, refA)).toBeNull();
    // Another thread is unaffected.
    expect(store().autoOpen(refB, tabB)).toBe(true);

    // Opening it by hand brings it back and lets agents show it again.
    store().open(refA, tabA);
    expect(selectThreadPreviewMiniPlayer(store().byThreadKey, refA)).toMatchObject({
      source: tabA,
    });
    store().close(refA);
    expect(store().autoOpen(refA, tabB)).toBe(true);
  });
});
