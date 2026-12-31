import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

const titles = vi.hoisted(() => new Map<string, string>());

vi.mock(import("../state/server"), async (original) => {
  const actual = await original();
  const noConfig = Atom.make(null);
  return {
    ...actual,
    serverEnvironment: { ...actual.serverEnvironment, configValueAtom: (() => noConfig) as never },
  };
});
vi.mock(import("../state/entities"), async (original) => ({
  ...(await original()),
  useThreadShell: ((ref: ScopedThreadRef | null) => {
    const title = ref === null ? undefined : titles.get(ref.threadId);
    return title === undefined
      ? null
      : {
          id: ref!.threadId,
          projectId: "project-1",
          title,
          lineage: {
            rootThreadId: ref!.threadId,
            parentThreadId: null,
            relationshipToParent: null,
          },
        };
  }) as never,
  useThreadRefs: (() => []) as never,
  useProject: (() => null) as never,
}));
vi.mock(import("../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironmentSaved: (() => true) as never,
  useEnvironmentConnected: (() => true) as never,
  useEnvironmentIdentities: (() => [
    { environmentId: EnvironmentId.make("environment-1"), label: "Here" },
  ]) as never,
  useConnectedEnvironmentIds: (() => [EnvironmentId.make("environment-1")]) as never,
}));
// The server answers for threads this client has not loaded, under any id the link may mean.
vi.mock(import("../state/orchestration"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    orchestrationEnvironment: {
      ...actual.orchestrationEnvironment,
      threadLinkMetadata: (({ input }: { input: { threadIds: ReadonlyArray<string> } }) =>
        Atom.make(
          AsyncResult.success(
            Object.fromEntries(
              input.threadIds.flatMap((threadId) => {
                const title = titles.get(threadId);
                return title === undefined ? [] : [[threadId, { title, projectId: null }]];
              }),
            ),
          ),
        )) as never,
    },
  };
});

import { act, render } from "../../test/render";
import ChatMarkdown from "./ChatMarkdown";
import { SharedTooltipProvider } from "./ui/shared-tooltip";

const environmentId = EnvironmentId.make("environment-1");

function setup(threadTitles: Record<string, string> = {}) {
  titles.clear();
  for (const [threadId, title] of Object.entries(threadTitles)) titles.set(threadId, title);
}

function renderInRouter(text: string) {
  return render(
    <SharedTooltipProvider>
      <ChatMarkdown cwd="/tmp/project" environmentId={environmentId} text={text} />
    </SharedTooltipProvider>,
    { router: "/environment-1/current" },
  );
}

it("opens a linked thread in the app under its current title", async () => {
  setup({ "thread-1": "Fix the build" });
  await using screen = await renderInRouter("See [Old name](t3-thread://v1/thread-1) for details.");

  const link = screen.container.querySelector("a");
  expect(link?.textContent).toBe("Fix the build");
  expect(link?.getAttribute("target")).toBeNull();

  await act(async () => link?.click());
  expect(screen.router?.state.location.pathname).toBe("/environment-1/thread-1");
});

it("follows a percent-encoded id to the thread it names", async () => {
  setup({ "thread:project:1": "Delegated task" });
  await using screen = await renderInRouter("[task](t3-thread://v1/thread%3Aproject%3A1)");

  const link = screen.getByRole("link", { name: "Thread, Delegated task" });
  await expect.element(link).toHaveTextContent("Delegated task");
  await act(async () => (link.element() as HTMLElement).click());
  expect(screen.router?.state.location.pathname).toBe(
    `/environment-1/${encodeURIComponent(ThreadId.make("thread:project:1"))}`,
  );
});

it("keeps the written label for a thread this environment no longer has", async () => {
  setup();
  await using screen = await renderInRouter("[Removed work](t3-thread://v1/gone)");

  const chip = screen.getByLabelText("Unavailable context, Removed work");
  await expect.element(chip).toHaveTextContent("Removed work");
  expect(screen.container.querySelector("a")).toBeNull();
  await chip.hover();
  await expect.element(page.getByText("Thread no longer available")).toBeVisible();
});
