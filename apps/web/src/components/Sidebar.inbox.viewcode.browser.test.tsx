import {
  BearerConnectionCredential,
  BearerConnectionProfile,
  BearerConnectionRegistration,
  BearerConnectionTarget,
} from "@t3tools/client-runtime/connection";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { EnvironmentId, ProjectId, RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { environmentCatalog } from "~/connection/catalog";
import * as primaryAuth from "~/environments/primary/auth";
import { updateClientSettings } from "~/hooks/useSettings";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useUiStateStore } from "~/uiStateStore";
import {
  CLAUDE_PROVIDER,
  CODEX_PROVIDER,
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
  type FakeThread,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

vi.mock("~/environments/primary/auth", { spy: true });
vi.mock("~/components/ThreadRouteView", () => ({ ThreadRouteView: () => null }));
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const HARBOR = ProjectId.make("project-harbor");
const ATLAS = ProjectId.make("project-atlas");
const at = (minute: number) =>
  DateTime.makeUnsafe(`2026-03-17T19:${String(minute).padStart(2, "0")}:00.000Z`);
const chat = (
  title: string,
  projectId: ProjectId,
  shell: NonNullable<FakeThread["shell"]> = {},
): FakeThread => ({
  ...threadWithHistory(title.toLowerCase().replaceAll(" ", "-"), 1),
  title,
  shell: { projectId, latestRunCompletedAt: at(10), lastVisitedAt: at(20), ...shell },
});
const question = {
  id: RuntimeRequestId.make("request-refund"),
  kind: "user_input" as const,
  createdAt: at(30),
};

const read = chat("Tag search", ATLAS, { latestRunCompletedAt: at(15) });
const older = chat("Import from CSV", HARBOR);
const finished = chat("Offline map tiles", ATLAS, { latestRunCompletedAt: at(40) });
const asks = chat("Refund flow", HARBOR, { pendingRuntimeRequest: question });
const working = chat("Audit log export", ATLAS, {
  status: "running",
  latestRunCompletedAt: null,
});
const inboxThreads = [read, older, finished, asks, working];

async function openSidebar(
  open: FakeThread,
  threads: ReadonlyArray<FakeThread> = inboxThreads,
  environment: Pick<
    NonNullable<Parameters<typeof installFakeEnvironment>[1]>,
    "acceptCommands" | "capabilities"
  > = {},
  sidebarView: "inbox" | "projects" = "inbox",
) {
  await using stack = new AsyncDisposableStack();
  localStorage.clear();
  useUiStateStore.setState({
    sidebarView,
    projectExpandedById: {},
    threadLastVisitedAtById: Object.fromEntries(
      threads.map((thread) => [
        scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, thread.id)),
        DateTime.formatIso(at(20)),
      ]),
    ),
  });
  stack.use(
    installFakeEnvironment(threads, {
      ...environment,
      providers: [
        {
          ...CODEX_PROVIDER,
          usageLimits: {
            checkedAt: DateTime.formatIso(at(20)),
            windows: [{ id: "weekly", kind: "weekly", label: "Weekly", usedPercent: 85 }],
          },
        },
        CLAUDE_PROVIDER,
      ],
      extraProjects: [
        { id: HARBOR, title: "harbor" },
        { id: ATLAS, title: "atlas" },
      ],
    }),
  );
  stack.use(
    vi
      .spyOn(primaryAuth, "resolveInitialServerAuthGateState")
      .mockResolvedValue({ status: "authenticated" }),
  );
  await page.viewport(1400, 900);
  const screen = stack.use(await openApp(`/${ENVIRONMENT_ID}/${open.id}`));
  return { app: stack.move(), router: screen.router };
}

const titlesIn = (group: string) =>
  [
    ...page
      .getByRole("group", { name: group, exact: true })
      .element()
      .querySelectorAll('[data-testid="sidebar-row"]'),
  ].map((row) => row.querySelector(".sr-only")?.textContent);

it("lists every chat once by what it wants, and files a finished one under Earlier once seen", async () => {
  const { app } = await openSidebar(read);
  await using _app = app;
  await expect.element(page.getByRole("group", { name: "Needs you", exact: true })).toBeVisible();
  expect(titlesIn("Needs you")).toEqual(["Refund flow"]);
  expect(titlesIn("Done")).toEqual(["Offline map tiles"]);
  expect(titlesIn("Working")).toEqual(["Audit log export"]);
  expect(titlesIn("Earlier")).toEqual(["Tag search", "Import from CSV"]);
  await expect
    .element(page.getByRole("button", { name: /^Inbox/ }).getByLabelText("1 waiting on you"))
    .toBeVisible();

  // Opening the chat records the visit; the chat view that does so is not mounted here.
  useUiStateStore
    .getState()
    .markThreadVisited(
      scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, finished.id)),
      DateTime.formatIso(at(50)),
    );
  await vi.waitFor(() => expect(titlesIn("Earlier")).toContain("Offline map tiles"));
  await expect
    .element(page.getByRole("group", { name: "Done", exact: true }))
    .not.toBeInTheDocument();
});

it("keeps the open chat listed while its group is folded", async () => {
  const { app } = await openSidebar(read);
  await using _app = app;
  await page.getByRole("button", { name: /^Earlier/ }).click();
  await vi.waitFor(() => expect(titlesIn("Earlier")).toEqual(["Tag search"]));
});

it("steps through chats in the order of the view on screen, and remembers the view", async () => {
  const { app, router } = await openSidebar(asks);
  await using _app = app;
  const path = (thread: FakeThread) => `/${ENVIRONMENT_ID}/${thread.id}`;
  await expect.element(page.getByRole("group", { name: "Needs you", exact: true })).toBeVisible();
  await userEvent.keyboard("{Control>}{Shift>}]{/Shift}{/Control}");
  await vi.waitFor(() => expect(router.state.location.pathname).toBe(path(finished)));

  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect.element(page.getByTestId("sidebar-project-row").first()).toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Needs you", exact: true }))
    .not.toBeInTheDocument();
  expect(useUiStateStore.getState().sidebarView).toBe("projects");
});

it("keeps the usage ring, RockBot, Settings and phone buttons in the rail beside the Inbox", async () => {
  const { app } = await openSidebar(read);
  await using _app = app;
  const rail = page.getByRole("navigation", { name: "App rail" });
  await expect.element(rail.getByRole("button", { name: /15% left|15% remaining/ })).toBeVisible();
  for (const name of [/RockBot/, "Settings", "Connect device"]) {
    await expect.element(rail.getByRole("button", { name })).toBeVisible();
  }
});

it("keeps a way Home and the version in the rail, printed only with the Version pill setting", async () => {
  const { app, router } = await openSidebar(read);
  await using _app = app;
  const home = page
    .getByRole("navigation", { name: "App rail" })
    .getByRole("link", { name: "ViewCode home" });
  await expect.element(home).toBeVisible();
  expect(home.element().textContent).toBe("");

  await updateClientSettings({ environmentIdentificationMode: "pill" });
  await vi.waitFor(() => expect(home.element().textContent).toMatch(/^\d+\.\d+\.\d+$/));

  await home.click();
  await vi.waitFor(() => expect(router.state.location.pathname).toMatch(/^\/draft\//));
  // Home's own draft is open: the link must not push it again as a second Back stop.
  const entries = router.history.length;
  await home.click();
  expect(router.history.length).toBe(entries);
});

it("says how many folded helpers need the user, and marks a chat on another computer", async () => {
  const lead = chat("Seed data", HARBOR);
  const helper = (title: string, shell: NonNullable<FakeThread["shell"]> = {}): FakeThread => ({
    ...chat(title, HARBOR, shell),
    providerSubagentOf: lead.id,
  });
  const { app } = await openSidebar(read, [
    ...inboxThreads,
    lead,
    helper("Parse header row", { pendingRuntimeRequest: question }),
    helper("Map columns", { status: "running", latestRunCompletedAt: null }),
    helper("Write fixtures"),
  ]);
  await using stack = new AsyncDisposableStack();
  stack.use(app);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect
    .element(page.getByRole("group", { name: "Needs you", exact: true }))
    .not.toBeInTheDocument();

  // Open, the helpers' own rows say it; folded, the chat says the most urgent thing and the total.
  expect(document.querySelector("[data-folded-agents]")).toBeNull();
  await page.getByRole("button", { name: "Collapse child agents" }).click();
  const folded = page.getByRole("button", {
    name: "Expand child agents, 1 need you, 1 working, 1 done",
  });
  await expect.element(folded).toHaveTextContent("3");
  const urgent = document.querySelectorAll("[data-folded-agents]");
  expect(
    [...urgent].map((mark) => [mark.getAttribute("data-folded-agents"), mark.textContent]),
  ).toEqual([["needs-you", "1"]]);

  // One computer in view: no row carries a machine mark.
  expect(document.querySelector("[data-sidebar-machine]")).toBeNull();
  const other = EnvironmentId.make("environment-render-other");
  stack.defer(async () => {
    await runAtomCommand(appAtomRegistry, environmentCatalog.remove, other);
  });
  const connectionId = "bearer:other";
  await runAtomCommand(
    appAtomRegistry,
    environmentCatalog.register,
    new BearerConnectionRegistration({
      target: new BearerConnectionTarget({ environmentId: other, label: "Other", connectionId }),
      profile: new BearerConnectionProfile({
        connectionId,
        environmentId: other,
        label: "Other",
        httpBaseUrl: "http://other.test",
        wsBaseUrl: "ws://other.test",
      }),
      credential: new BearerConnectionCredential({ token: "token" }),
    }),
  );
  // The fake's second machine mirrors the first, so each chat now has a remote twin: half the
  // rows carry the mark, in Projects as well as the Inbox.
  await expect.element(page.getByLabelText(/^Runs on /).first()).toBeVisible();
  const rows = () => document.querySelectorAll('[data-testid="sidebar-row"]').length;
  const marks = () => document.querySelectorAll("[data-sidebar-machine]").length;
  await vi.waitFor(() => expect(marks()).toBe(rows() / 2));
  await page.getByRole("button", { name: /^Inbox/ }).click();
  await expect.element(page.getByRole("group", { name: "Needs you", exact: true })).toBeVisible();
  await vi.waitFor(() => expect(marks()).toBe(rows() / 2));
});

// "Archive all" is a bulk action on a folder's Settled group. It must ask first, take each
// settled chat with its agents, and leave every other chat alone.
// A server that archives a lead's agents with it (`threadArchiveCascadesAgents`) is sent the
// leads alone, so restoring a lead brings its agents back; an older one gets agents first.
it.each([
  { server: "older", cascades: false },
  { server: "cascading", cascades: true },
])(
  "archives a folder's settled chats with their agents, after asking ($server server)",
  async ({ cascades }) => {
    const settled = (minute: number) => ({
      settledOverride: "settled" as const,
      settledAt: at(minute),
    });
    const lead = chat("Seed data", HARBOR, settled(12));
    const helper: FakeThread = { ...chat("Parse header row", HARBOR), providerSubagentOf: lead.id };
    const solo = chat("Import from CSV", HARBOR, settled(11));
    // Settled, but one of its agents still works: the tree stays active.
    const busyLead = chat("Offline map tiles", HARBOR, settled(13));
    const busyHelper: FakeThread = {
      ...chat("Fetch tiles", HARBOR, { status: "running", latestRunCompletedAt: null }),
      providerSubagentOf: busyLead.id,
    };
    const { app } = await openSidebar(
      asks,
      [asks, lead, helper, solo, busyLead, busyHelper],
      {
        acceptCommands: true,
        capabilities: { threadSettlement: true, threadArchiveCascadesAgents: cascades },
      },
      "projects",
    );
    await using _app = app;
    await expect
      .element(page.getByTestId("sidebar-settled-group"))
      .toHaveTextContent("Settled · 2");
    const archived = () =>
      dispatchedCommands().flatMap((command) =>
        command.type === "thread.archive" ? [command.threadId] : [],
      );

    await page.getByRole("button", { name: "Archive all settled threads" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog.getByText("Archive all 2 settled threads?")).toBeVisible();
    await expect.element(dialog.getByText(/^Their agents are archived with them/)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(archived()).toEqual([]);

    await page.getByRole("button", { name: "Archive all settled threads" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await vi.waitFor(() =>
      expect(archived()).toEqual(cascades ? [lead.id, solo.id] : [helper.id, lead.id, solo.id]),
    );
  },
);
