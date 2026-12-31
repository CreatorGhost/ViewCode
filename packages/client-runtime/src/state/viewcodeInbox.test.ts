import { describe, expect, it } from "vite-plus/test";

import { groupInboxNodes, type InboxThreadState } from "./viewcodeInbox.ts";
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
