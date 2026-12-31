import {
  agentMcpServerList,
  ALL_AGENTS,
  isAgentMcpServerInT3,
} from "@t3tools/client-runtime/tools-settings";
import {
  suggestMcpServerName,
  type AgentMcpServer,
  type McpServerConfig,
} from "@t3tools/contracts/agentTools";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isAgentMcpServerOff } from "@t3tools/shared/agentTools";
import { useAtomValue } from "@effect/atom-react";
import { T, useGT, useMessages } from "gt-react";
import type { ReactNode } from "react";

import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import type { Icon } from "../Icons";
import { McpServerIcon } from "../McpServerIcon";
import { DialogDescription, DialogHeader, DialogPanel, DialogTitle } from "../ui/dialog";
import { isPopularAppConnected, POPULAR_APPS, type PopularApp } from "./connectApps";

const TILE_CLASS_NAME =
  "flex min-h-28 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border bg-card px-2 py-3 text-center outline-none transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset disabled:cursor-default disabled:opacity-60 disabled:hover:border-border disabled:hover:bg-card";

const BRAND_ICONS: Partial<Record<PopularApp["id"], Icon>> = {};

/** A neutral tile for an app without a logo here: its first letter. */
function Monogram({ name }: { readonly name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-8 items-center justify-center rounded-lg bg-muted text-sm font-semibold text-foreground uppercase"
    >
      {name.trim().charAt(0) || "?"}
    </span>
  );
}

function CustomArt() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 32 32"
      className="size-8"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="4" width="24" height="24" rx="6" strokeDasharray="4 4" />
      <path d="M16 11v10M11 16h10" />
    </svg>
  );
}

function Tile({
  art,
  name,
  line,
  ...props
}: {
  readonly art: ReactNode;
  readonly name: string;
  readonly line: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={TILE_CLASS_NAME} {...props}>
      <span className="mb-1 flex size-8 items-center justify-center">{art}</span>
      <span className="max-w-full truncate text-sm font-semibold">{name}</span>
      <span className="max-w-full truncate text-xs text-muted-foreground">{line}</span>
    </button>
  );
}

function TileGroup({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="grid gap-2">
      <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{children}</div>
    </section>
  );
}

/** One agent's server that ViewCode could add, with who has it. */
/** Where a detected server points: its host, or the program it runs. */
function foundAppAddress(server: AgentMcpServer): string {
  const transport = server.transport;
  if (transport === undefined) return "";
  if (transport.type === "http") {
    try {
      return new URL(transport.url).host;
    } catch {
      return transport.url;
    }
  }
  return transport.command;
}

export interface FoundApp {
  readonly server: AgentMcpServer;
  readonly from: string;
}

/**
 * The front door of Connect an app: what this computer's agents already use, the hosted apps one
 * tap connects, then Custom. A tile only opens the form that adds it; nothing is added here.
 */
export function ConnectAppTiles({
  found,
  popular,
  onFound,
  onPopular,
  onCustom,
}: {
  readonly found: ReadonlyArray<FoundApp>;
  readonly popular: ReadonlyArray<{ readonly app: PopularApp; readonly connected: boolean }>;
  readonly onFound: (server: AgentMcpServer) => void;
  readonly onPopular: (app: PopularApp) => void;
  readonly onCustom: () => void;
}) {
  const gt = useGT();
  const custom = (
    <Tile
      data-app-tile="custom"
      art={<CustomArt />}
      name={gt({ context: "tile that connects an app by its command or URL" })`Custom`}
      line={<T>Command or URL</T>}
      onClick={onCustom}
    />
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Connect an app</T>
        </DialogTitle>
        <DialogDescription>
          <T>Pick one. Your agents can then use it.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid gap-5">
          {found.length > 0 ? (
            <TileGroup label={<T>Found on this computer</T>}>
              {found.map(({ server, from }) => (
                <Tile
                  key={`${server.name}\n${from}`}
                  data-app-tile={`found:${server.name}`}
                  art={
                    server.icon === undefined ? (
                      <Monogram name={server.name} />
                    ) : (
                      <McpServerIcon icon={server.icon} className="size-8" />
                    )
                  }
                  name={server.name}
                  line={from}
                  onClick={() => onFound(server)}
                />
              ))}
            </TileGroup>
          ) : null}
          {popular.length > 0 ? (
            <TileGroup label={<T>Popular</T>}>
              {popular.map(({ app, connected }) => {
                const Brand = BRAND_ICONS[app.id];
                return (
                  <Tile
                    key={app.id}
                    data-app-tile={`popular:${app.id}`}
                    disabled={connected}
                    art={
                      Brand === undefined ? (
                        <Monogram name={app.name} />
                      ) : (
                        <Brand aria-hidden className="size-7" />
                      )
                    }
                    name={app.name}
                    line={
                      connected
                        ? gt({ context: "app is already connected" })`Added`
                        : gt({ context: "how a hosted app connects" })`Sign in`
                    }
                    onClick={() => onPopular(app)}
                  />
                );
              })}
              {custom}
            </TileGroup>
          ) : null}
          {popular.length === 0 ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{custom}</div>
          ) : null}
        </div>
      </DialogPanel>
    </>
  );
}

/** The tiles for one environment: its agents' servers ViewCode lacks, and the popular apps. */
export function ConnectAppPicker({
  environmentId,
  onImport,
  onPopular,
  onCustom,
}: {
  readonly environmentId: EnvironmentId;
  readonly onImport: (server: AgentMcpServer, name: string) => void;
  readonly onPopular: (app: PopularApp, name: string) => void;
  readonly onCustom: () => void;
}) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const query = useEnvironmentQuery(
    serverEnvironment.agentMcpServers({ environmentId, input: {} }),
    useMessages(),
  );
  const configs: Readonly<Record<string, McpServerConfig>> = settings?.mcpServers ?? {};
  const names = new Set(Object.keys(configs));
  const found =
    settings === null || query.data === null
      ? []
      : agentMcpServerList(query.data.servers, settings, ALL_AGENTS)
          .servers.filter(
            (server) =>
              server.transport !== undefined &&
              !isAgentMcpServerInT3(server, configs) &&
              !isAgentMcpServerOff(settings, server.name),
          )
          .map((server) => ({
            server,
            // The address tells a config-file server from a Popular app that shares its name.
            from: `${[...new Set(server.sources.map((source) => source.agent))].join(", ")} · ${foundAppAddress(server)}`,
          }));
  return (
    <ConnectAppTiles
      found={found}
      popular={POPULAR_APPS.map((app) => ({
        app,
        connected: isPopularAppConnected(app, configs),
      }))}
      onFound={(server) => onImport(server, suggestMcpServerName(server.name, names))}
      onPopular={(app) => onPopular(app, suggestMcpServerName(app.id, names))}
      onCustom={onCustom}
    />
  );
}
