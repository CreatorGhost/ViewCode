import type { AgentMcpServer } from "@t3tools/contracts/agentTools";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { Dialog, DialogPopup } from "../ui/dialog";
import { ConnectAppTiles } from "./ConnectAppPicker";
import { POPULAR_APPS } from "./connectApps";

// Guards ViewCode's "Connect an app": tiles first, and a tile only hands on what was picked.
const notes: AgentMcpServer = {
  name: "notes",
  transport: { type: "http", url: "https://notes.example/mcp", headers: [] },
  valuesToEnter: [],
  dropped: [],
  sources: [{ agent: "Codex", driver: ProviderDriverKind.make("codex"), file: "~/.codex/c.toml" }],
};
const tile = (id: string) =>
  document.querySelector<HTMLButtonElement>(`button[data-app-tile="${id}"]`);

it("lists found apps, popular apps, then Custom, and adds nothing by itself", async () => {
  const picked: Array<string> = [];
  await using _screen = await render(
    <Dialog open>
      <DialogPopup>
        <ConnectAppTiles
          found={[{ server: notes, from: "Codex" }]}
          popular={POPULAR_APPS.map((app) => ({ app, connected: false }))}
          onFound={(server) => picked.push(`found:${server.name}`)}
          onPopular={(app) => picked.push(`popular:${app.id}`)}
          onCustom={() => picked.push("custom")}
        />
      </DialogPopup>
    </Dialog>,
  );
  expect(document.body.textContent).toContain("Connect an app");
  expect(
    [...document.querySelectorAll("button[data-app-tile]")].map((element) =>
      element.getAttribute("data-app-tile"),
    ),
  ).toEqual(["found:notes", ...POPULAR_APPS.map((app) => `popular:${app.id}`), "custom"]);
  expect(tile("found:notes")?.textContent).toContain("Codex");
  expect(tile(`popular:${POPULAR_APPS[0].id}`)?.disabled).toBe(false);
  expect(picked).toEqual([]);
  tile("found:notes")?.click();
  tile(`popular:${POPULAR_APPS[0].id}`)?.click();
  tile("custom")?.click();
  expect(picked).toEqual(["found:notes", `popular:${POPULAR_APPS[0].id}`, "custom"]);
});
