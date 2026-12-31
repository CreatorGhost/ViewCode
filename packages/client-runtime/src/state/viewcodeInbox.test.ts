import { describe, expect, it, vi } from "vite-plus/test";

import {
  arrangeInbox,
  groupInboxNodes,
  inboxReturns,
  type InboxThreadState,
} from "./viewcodeInbox.ts";
import type { EnvironmentThreadShell } from "./models.ts";
import type { SidebarThreadTreeNode } from "./threadTree.ts";

type Thread = { readonly id: string } & Partial<InboxThreadState>;

const node = (
  thread: Thread,
  children: SidebarThreadTreeNode<Thread>[] = [],
): SidebarThreadTreeNode<Thread> => ({
  key: thread.id,
  thread,
  children,
  descendantCount: children.length,
  workingDescendantCount: 0,
});

const stateOf = (thread: Thread): InboxThreadState => ({
  needsUser: false,
  working: false,
  failed: false,
  unseen: false,
  ...thread,
});

const group = (nodes: SidebarThreadTreeNode<Thread>[]) =>
  Object.fromEntries(
    Object.entries(groupInboxNodes(nodes, stateOf)).map(([key, value]) => [
      key,
      value.map((entry) => entry.key),
    ]),
  );

describe("groupInboxNodes", () => {
  it("lists each chat once, under what it wants most, in the order given", () => {
    expect(
      group([
        node({ id: "read" }),
        node({ id: "asks", needsUser: true, working: true, unseen: true }),
        node({ id: "runs", working: true, unseen: true }),
        node({ id: "finished", unseen: true }),
        node({ id: "finished-too", unseen: true }),
      ]),
    ).toEqual({
      "needs-you": ["asks"],
      done: ["finished", "finished-too"],
      working: ["runs"],
      earlier: ["read"],
    });
  });

  it("lifts a chat whose agent, at any depth, waits on the user or works", () => {
    expect(
      group([
        node({ id: "lead-a", unseen: true }, [
          node({ id: "agent" }, [node({ id: "nested", needsUser: true })]),
        ]),
        node({ id: "lead-b", unseen: true }, [node({ id: "busy", working: true })]),
        node({ id: "lead-c" }, [node({ id: "agent-finished", unseen: true })]),
      ]),
    ).toEqual({ "needs-you": ["lead-a"], done: [], working: ["lead-b"], earlier: ["lead-c"] });
  });

  it("asks for the user about a failure only until they open it", () => {
    expect(
      group([
        node({ id: "new-failure", failed: true, unseen: true }),
        node({ id: "seen-failure", failed: true }),
      ]),
    ).toEqual({ "needs-you": ["new-failure"], done: [], working: [], earlier: ["seen-failure"] });
  });
});

describe("arrangeInbox", () => {
  const chat = (id: string, sentAt: string, completedAt: string | null = null) =>
    ({
      id,
      environmentId: "env",
      createdAt: "2026-01-01T00:00:00.000Z",
      latestUserAuthoredMessageAt: sentAt,
      latestRun: {
        runId: `run-${id}`,
        status: completedAt === null ? "running" : "completed",
        requestedAt: sentAt,
        completedAt,
      },
    }) as unknown as EnvironmentThreadShell;
  const arrange = (chats: EnvironmentThreadShell[]) => {
    const groups = arrangeInbox(
      chats.map((thread) => ({
        key: thread.id,
        thread,
        children: [],
        descendantCount: 0,
        workingDescendantCount: 0,
      })),
      (thread) => ({
        needsUser: false,
        failed: false,
        working: thread.latestRun?.status === "running",
        unseen: thread.latestRun?.status === "completed",
      }),
      inboxReturns.getSnapshot(),
    );
    return Object.fromEntries(
      Object.entries(groups).map(([key, nodes]) => [key, nodes.map((node) => node.key)]),
    );
  };

  it("orders finished chats by when they came back, and working ones by the last send", () => {
    expect(
      arrange([
        chat("sent-last", "2026-01-02T03:00:00.000Z", "2026-01-02T03:01:00.000Z"),
        chat("back-last", "2026-01-02T01:00:00.000Z", "2026-01-02T05:00:00.000Z"),
        chat("runs-old", "2026-01-02T01:00:00.000Z"),
        chat("runs-new", "2026-01-02T02:00:00.000Z"),
      ]),
    ).toEqual({
      "needs-you": [],
      done: ["back-last", "sent-last"],
      working: ["runs-new", "runs-old"],
      earlier: [],
    });
  });

  it("holds a chat in Working for a moment after its run ends, then moves it and says so", () => {
    vi.useFakeTimers({ now: Date.parse("2026-01-03T00:00:10.000Z") });
    try {
      arrange([chat("hops", "2026-01-03T00:00:00.000Z")]);
      const ended = chat("hops", "2026-01-03T00:00:00.000Z", "2026-01-03T00:00:10.000Z");
      expect(arrange([ended])["working"]).toEqual(["hops"]);
      const before = inboxReturns.getSnapshot();
      vi.advanceTimersByTime(3_000);
      expect(inboxReturns.getSnapshot()).not.toBe(before);
      expect(arrange([ended])["done"]).toEqual(["hops"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
