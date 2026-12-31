/**
 * ViewCode: the previous turn stays open until the next one starts, so a send
 * folds a tall work log away while the list follows the end. These run the real
 * list in a browser, because the jump comes from the list library reacting to
 * that fold, not from logic a unit test can see.
 */
import { EnvironmentId, MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import type { LegendListRef } from "@legendapp/list/react";
import { createRef, useEffect, useState, type ComponentProps, type ReactElement } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { act, render } from "../../../test/render";

import { MessagesTimeline } from "./MessagesTimeline";

const CREATED_AT = "2026-03-17T19:12:28.000Z";

type TimelineProps = ComponentProps<typeof MessagesTimeline>;
type Entry = TimelineProps["timelineEntries"][number];

// The timeline remembers scroll position per thread key, so every render gets a fresh thread.
let threadCount = 0;

function baseProps(): Omit<TimelineProps, "timelineEntries"> {
  threadCount += 1;
  return {
    isWorking: false,
    listRef: createRef<LegendListRef | null>(),
    latestRun: null,
    turnDiffSummaries: [],
    runs: [],
    routeThreadKey: `environment-local:follow-up-send-${threadCount}`,
    onOpenThread: () => {},
    onForkFromRun: async () => {},
    supportsConversationRollback: false,
    onRevertToTurnCount: () => {},
    isRevertingCheckpoint: false,
    onImageExpand: () => {},
    activeThreadEnvironmentId: EnvironmentId.make("environment-local"),
    markdownCwd: undefined,
    resolvedTheme: "light",
    timestampFormat: "locale",
    workspaceRoot: undefined,
    anchorMessageId: null,
    onAnchorReady: () => {},
    onAnchorSizeChanged: () => {},
    contentInsetEndAdjustment: 0,
    emptyPlaceholderInset: 0,
    liveFollowEnabled: true,
    onIsAtEndChange: () => {},
  };
}

function message(
  text: string,
  overrides: Partial<Extract<Entry, { kind: "message" }>["message"]> = {},
  id = "message-1",
): Entry {
  return {
    id: `entry-${id}`,
    kind: "message",
    createdAt: CREATED_AT,
    message: {
      id: MessageId.make(id),
      role: "user",
      text,
      runId: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      streaming: false,
      ...overrides,
    },
  };
}

async function renderElement(element: ReactElement) {
  const container = document.createElement("div");
  container.style.cssText = "height: 1200px; width: 900px; display: flex; flex-direction: column;";
  return render(element, { container, router: false });
}

describe("MessagesTimeline follow-up send", () => {
  const firstRun = RunId.make("run-first");
  const secondRun = RunId.make("run-second");
  const paragraph = "A step the agent explained while it worked. ".repeat(30);
  const history = Array.from({ length: 6 }, (_, index) =>
    message(
      `Earlier ${index}\n\n${"Long paragraph. ".repeat(80)}`,
      { role: "assistant" },
      `h-${index}`,
    ),
  );
  const previousTurn = (finalText: string) => [
    message("First prompt.", { runId: firstRun }, "prompt-1"),
    ...Array.from({ length: 10 }, (_, index) =>
      message(
        `Step ${index}. ${paragraph}`,
        { role: "assistant", runId: firstRun },
        `step-${index}`,
      ),
    ),
    message(finalText, { role: "assistant", runId: firstRun }, "final-1"),
  ];
  type Stage = "idle" | "sent" | "started" | "replying";

  async function renderChat(finalText: string) {
    const props = baseProps();
    const controls: { stage?: (next: Stage) => void; follow?: (next: boolean) => void } = {};
    function Chat() {
      const [stage, setStage] = useState<Stage>("idle");
      const [following, setFollowing] = useState(true);
      useEffect(() => {
        controls.stage = setStage;
        controls.follow = setFollowing;
      }, []);
      const started = stage === "started" || stage === "replying";
      return (
        <div
          className="contents"
          onWheelCapture={(event) => event.deltaY < 0 && setFollowing(false)}
        >
          <MessagesTimeline
            {...props}
            contentInsetEndAdjustment={140}
            liveFollowEnabled={following}
            anchorMessageId={started ? MessageId.make("prompt-2") : null}
            isWorking={stage !== "idle"}
            latestRun={
              started
                ? { runId: secondRun, status: "running", startedAt: CREATED_AT, completedAt: null }
                : {
                    runId: firstRun,
                    status: "completed",
                    startedAt: CREATED_AT,
                    completedAt: CREATED_AT,
                  }
            }
            runningRunId={started ? secondRun : null}
            timelineEntries={[
              ...history,
              ...previousTurn(finalText),
              ...(stage === "idle"
                ? []
                : [message("Second prompt.", { runId: started ? secondRun : null }, "prompt-2")]),
              ...(stage === "replying"
                ? [
                    message(
                      `Reply. ${paragraph}`,
                      { role: "assistant", runId: secondRun, streaming: true },
                      "reply-2",
                    ),
                  ]
                : []),
            ]}
          />
        </div>
      );
    }
    const screen = await renderElement(<Chat />);
    await vi.waitFor(() => {
      const node = props.listRef.current?.getScrollableNode();
      expect(node?.scrollHeight ?? 0).toBeGreaterThan(node?.clientHeight ?? 0);
    });
    const list = props.listRef.current!;
    const viewport = list.getScrollableNode()!;
    const distanceFromEnd = () =>
      Math.round(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop);
    const go = async (next: Stage) => {
      await act(async () => controls.stage?.(next));
    };
    const follow = async (next: boolean) => {
      await act(async () => controls.follow?.(next));
    };
    return { screen, list, viewport, distanceFromEnd, go, follow };
  }

  const shortFinal = "All done.";
  const longFinal = `All done. ${"A long final answer the reader scrolls through. ".repeat(260)}`;

  // ChatView's send: following is on, the optimistic prompt is added, and the list moves to the
  // end on the next frame. The server's run arrives a few frames later; only then is the previous
  // turn no longer the latest, so that is when it folds.
  it.each([
    { answer: "a short answer", finalText: shortFinal },
    { answer: "a long answer", finalText: longFinal },
  ])("stays at the end when the previous turn folds after $answer", async ({ finalText }) => {
    const { screen, list, viewport, distanceFromEnd, go, follow } = await renderChat(finalText);
    await using _screen = screen;
    await vi.waitFor(() => expect(distanceFromEnd()).toBeLessThanOrEqual(1));
    const openHeight = viewport.scrollHeight;

    await follow(true);
    await go("sent");
    // Legend's scrollToEnd promise can stay pending once the jump lands; ChatView does not await it.
    await act(async () => {
      void list.scrollToEnd({ animated: false });
    });
    await vi.waitFor(() => expect(distanceFromEnd()).toBeLessThanOrEqual(1));

    // The fold lands first; the list must still be at the end once it has.
    await go("started");
    await vi.waitFor(() => expect(viewport.scrollHeight).toBeLessThan(openHeight - 1000));
    await vi.waitFor(() => expect(distanceFromEnd()).toBeLessThanOrEqual(1));

    await go("replying");
    await vi.waitFor(() => expect(screen.container.textContent).toContain("Reply."));
    await vi.waitFor(() => expect(distanceFromEnd()).toBeLessThanOrEqual(1));
  });

  it("does not pull a reader in history to the end when a turn starts on its own", async () => {
    const { screen, viewport, distanceFromEnd, go } = await renderChat(longFinal);
    await using _screen = screen;
    await vi.waitFor(() => expect(distanceFromEnd()).toBeLessThanOrEqual(1));
    await userEvent.wheel(viewport, { delta: { y: -900 } });
    await vi.waitFor(() => expect(distanceFromEnd()).toBeGreaterThan(800));

    await go("started");
    await go("replying");
    await vi.waitFor(() => expect(screen.container.textContent).toContain("Reply."));
    expect(distanceFromEnd()).toBeGreaterThan(800);
  });
});
