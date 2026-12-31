// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  CONNECTION_STATUS_SHOW_DELAY_MS as STATUS_SHOW_DELAY_MS,
  useDelayedConnectionStatus,
} from "./useDelayedConnectionStatus";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- AppState needs the native react-native module, which does not load here.
vi.mock("../../lib/appState", () => ({ useAppForeground: () => true }));

interface Pill {
  readonly label: string;
}

const RECONNECTING: Pill = { label: "Reconnecting…" };
const RETRYING: Pill = { label: "Can't connect · retrying" };

function Probe(props: { readonly status: Pill | null }) {
  return useDelayedConnectionStatus(props.status)?.label ?? null;
}

describe("useDelayedConnectionStatus", () => {
  let root: Root;
  let container: HTMLElement;
  const shown = () => container.textContent;
  const render = (status: Pill | null) => act(() => root.render(<Probe status={status} />));
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    container = document.createElement("div");
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  // ViewCode guard: Quick connect resumes take up to about 1.5 s; a shorter delay flashed the pill.
  it("waits at least 1.5 seconds before showing a reconnect", () => {
    expect(STATUS_SHOW_DELAY_MS).toBeGreaterThanOrEqual(1_500);
  });

  it("never shows a reconnect that finishes before the show delay", () => {
    render(RECONNECTING);
    advance(STATUS_SHOW_DELAY_MS - 1);
    expect(shown()).toBe("");
    render(null);
    advance(STATUS_SHOW_DELAY_MS * 4);
    expect(shown()).toBe("");
  });

  it("shows a lasting interruption, follows it, and hides once reconnected", () => {
    render(RECONNECTING);
    advance(STATUS_SHOW_DELAY_MS);
    expect(shown()).toBe(RECONNECTING.label);
    render(RETRYING);
    expect(shown()).toBe(RETRYING.label);
    render(null);
    expect(shown()).toBe("");
  });
});
