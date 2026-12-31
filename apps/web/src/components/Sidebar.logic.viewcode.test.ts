import { describe, expect, it } from "vite-plus/test";

import {
  filterSidebarProjectScopeItems,
  isSidebarListedThread,
  isSidebarTopLevelFork,
  sortLogicalProjectsForSidebar,
} from "./Sidebar.logic";

// ViewCode guard: forks are listed beside their source, not nested under it.
describe("isSidebarTopLevelFork (ViewCode)", () => {
  it("lists a fork at the top level", () => {
    expect(isSidebarTopLevelFork({ lineage: { relationshipToParent: "fork" } })).toBe(true);
  });

  it("keeps a sidechat under its parent", () => {
    expect(
      isSidebarTopLevelFork({ lineage: { relationshipToParent: "fork" }, kind: "sidechat" }),
    ).toBe(false);
  });

  // `/side`, `/btw` and "Add side chat" set upstream's flag and leave `kind` unset: the chat was
  // listed as an ordinary top-level chat.
  it("keeps a side chat started with /side under its parent and out of the list", () => {
    const side = { lineage: { relationshipToParent: "fork", sideChat: true }, kind: null } as const;
    expect(isSidebarTopLevelFork(side)).toBe(false);
    expect(isSidebarListedThread(side)).toBe(false);
    expect(isSidebarListedThread({ lineage: {}, kind: "sidechat" })).toBe(false);
    expect(isSidebarListedThread({ lineage: {}, kind: "orchestrator" })).toBe(false);
    expect(isSidebarListedThread({ lineage: {} })).toBe(true);
  });

  it("keeps subagents and plain threads as they were", () => {
    expect(isSidebarTopLevelFork({ lineage: { relationshipToParent: "subagent" } })).toBe(false);
    expect(isSidebarTopLevelFork({ lineage: { relationshipToParent: null } })).toBe(false);
  });
});

// ViewCode guard (0.1.16 merge): upstream dropped these with its thread-group sidebar; ViewCode's
// folder sidebar still filters its project menu and orders folders across machines with them.
describe("project folders (ViewCode)", () => {
  it("filters the project menu but keeps All and Add project out of a search", () => {
    const items = [{ value: "all" }, { value: "add-project" }, { value: "web" }, { value: "api" }];
    const matches = (item: { readonly value: string }, query: string) => item.value.includes(query);
    expect(filterSidebarProjectScopeItems({ items, query: " ", matches })).toBe(items);
    expect(filterSidebarProjectScopeItems({ items, query: "a", matches })).toEqual([
      { value: "api" },
    ]);
  });

  it("orders a folder by the threads of every machine it spans", () => {
    const folder = (projectKey: string, title: string, projectId: string) => ({
      id: projectKey,
      projectKey,
      title,
      memberProjectRefs: [{ environmentId: "env", projectId }],
    });
    const thread = (projectId: string, updatedAt: string) => ({
      environmentId: "env",
      projectId,
      archivedAt: null,
      createdAt: updatedAt,
      updatedAt,
    });
    const ordered = sortLogicalProjectsForSidebar(
      [folder("old", "Old", "p1"), folder("new", "New", "p2")],
      [thread("p1", "2026-01-01T00:00:00.000Z"), thread("p2", "2026-02-01T00:00:00.000Z")],
      "updated_at",
    );
    expect(ordered.map((project) => project.projectKey)).toEqual(["new", "old"]);
  });
});
