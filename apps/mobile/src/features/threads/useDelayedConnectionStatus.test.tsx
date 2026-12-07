// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useDelayedConnectionStatus } from "./useDelayedConnectionStatus";

// client-runtime's delayed-status show delay, which it no longer exports.
const STATUS_SHOW_DELAY_MS = 400;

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
