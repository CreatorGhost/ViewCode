/**
 * `viewcode quick-connect`: one command for a server with no screen (a VPS).
 * It sets up Quick connect when it is missing, then prints the pairing code.
 *
 * It runs beside the running server, not inside it: setup writes the settings
 * file, which that server watches, so its connector picks the relay up without
 * a restart. The server's settings service is not used here because it opens
 * the database and folds project settings, which belongs to the one server.
 */
import { AuthStandardClientScopes } from "@t3tools/contracts/auth";
import type { ViewCodeRelaySetupState } from "@t3tools/contracts/remoteAccess";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { fromLenientJson } from "@t3tools/shared/schemaJson";
import { RELAY_HOST_SECRET_NAME } from "@t3tools/shared/viewcodeRelayProtocol";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as GlobalFlag from "effect/cli/GlobalFlag";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as RelaySetup from "../relay/ViewCodeRelaySetup.ts";
import { RelaySetupFailure } from "../relay/wranglerRunner.ts";
import { buildPairingUrl } from "../startupAccess.ts";
import { authScopesFlag } from "./authScopes.ts";
import { baseDirFlag, DurationFromString } from "./config.ts";
import {
  discoverPairTarget,
  formatPairOutput,
  makePairServerConfig,
  mintPairingLink,
  resolveRelayPairingBase,
} from "./pair.ts";

export class QuickConnectSetupError extends Schema.TaggedError<QuickConnectSetupError>()(
  "QuickConnectSetupError",
  { detail: Schema.String },
) {
  override get message(): string {
    return this.detail;
  }
}

type SettingsFile = Readonly<Record<string, unknown>>;
type RelayPatch = { readonly enabled?: boolean; readonly url?: string | null };

const decodeSettingsFile = Schema.decodeUnknownEffect(
  fromLenientJson(Schema.Record(Schema.String, Schema.Unknown)),
);
const decodeRelaySettings = Schema.decodeUnknownOption(
  Schema.Struct({
    enabled: Schema.optional(Schema.Boolean),
    url: Schema.optional(Schema.String),
  }),
);

/** `viewcodeRelay` as the settings file has it; absent or malformed reads as not set up. */
const relaySettingsIn = (settings: SettingsFile) => {
  const relay = Option.getOrUndefined(decodeRelaySettings(settings.viewcodeRelay));
  const url = relay?.url?.trim() ?? "";
  return { enabled: relay?.enabled === true, url: url === "" ? null : url };
};

/** Every other key of the file is kept as it was; `url: null` removes the address. */
export const patchRelaySettings = (settings: SettingsFile, patch: RelayPatch): SettingsFile => {
  const current = relaySettingsIn(settings);
  const enabled = patch.enabled ?? current.enabled;
  const url = patch.url === undefined ? current.url : patch.url;
  return { ...settings, viewcodeRelay: { enabled, ...(url === null ? {} : { url }) } };
};

const saveFailure = () =>
  new RelaySetupFailure({ message: "Could not save Quick connect settings." });

/** Reads and patches `viewcodeRelay` in the settings file of a running server. */
export const settingsFileRelayAccess = Effect.fn("quickConnect.settingsFileRelayAccess")(function* (
  settingsPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // A missing file is an untouched home. One that does not parse is never
  // replaced: the write fails and the person's settings stay as they are.
  const read = Effect.gen(function* () {
    if (!(yield* fs.exists(settingsPath))) return {};
    return yield* fs.readFileString(settingsPath).pipe(Effect.flatMap(decodeSettingsFile));
  });
  return {
    current: read.pipe(
      Effect.map(relaySettingsIn),
      Effect.orElseSucceed(() => relaySettingsIn({})),
    ),
    readRelayUrl: read.pipe(
      Effect.map((settings) => relaySettingsIn(settings).url),
      Effect.orElseSucceed(() => null),
    ),
    saveRelaySettings: (patch: RelayPatch) =>
      read.pipe(
        Effect.flatMap((settings) =>
          writeFileStringAtomically({
            filePath: settingsPath,
            contents: `${JSON.stringify(patchRelaySettings(settings, patch), null, 2)}\n`,
          }),
        ),
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.mapError(saveFailure),
      ),
  };
});

/** Which setup a home needs: none, turning the stored relay back on, or a new one. */
export const quickConnectPlan = (input: {
  readonly enabled: boolean;
  readonly url: string | null;
  readonly hasSecret: boolean;
}): "ready" | "reuse" | "new" =>
  input.url === null || !input.hasSecret ? "new" : input.enabled ? "ready" : "reuse";

const signInLines = (signIn: NonNullable<ViewCodeRelaySetupState["signIn"]>) => {
  const page = signIn.openUrl ?? signIn.url;
  if (page === undefined) return signIn.lines;
  return [
    `Sign in to Cloudflare: open ${page} on any device.`,
    ...(signIn.code === undefined ? [] : [`Check that the page shows this code: ${signIn.code}`]),
  ];
};

const withDetails = (state: ViewCodeRelaySetupState, fallback: string) =>
  [state.message ?? fallback, ...(state.details === undefined ? [] : ["", state.details])].join(
    "\n",
  );

/**
 * Prints setup's progress until it ends. `ready`: the relay answered.
 * `waiting`: it is saved and the server keeps trying, so a code is still worth
 * printing. Anything the person has to act on fails with what to do.
 */
export const followRelaySetup = Effect.fn("quickConnect.followRelaySetup")(function* (input: {
  readonly setup: Pick<RelaySetup.ViewCodeRelaySetupShape, "changes" | "chooseAccount">;
  readonly account: Option.Option<string>;
  readonly print: (line: string) => Effect.Effect<void>;
}) {
  const printed = new Set<string>();
  const say = (lines: ReadonlyArray<string>) =>
    Effect.forEach(
      lines.filter((line) => line.trim() !== "" && !printed.has(line)),
      (line) => {
        printed.add(line);
        return input.print(line);
      },
      { discard: true },
    );
  const stop = (detail: string) => Effect.fail(new QuickConnectSetupError({ detail }));
  const carryOn = Effect.succeedNone as Effect.Effect<
    Option.Option<"ready" | "waiting">,
    QuickConnectSetupError
  >;
  let accountChosen = false;

  const onState = (state: ViewCodeRelaySetupState) => {
    switch (state.status) {
      case "running":
        return say(
          state.signIn === undefined
            ? state.message === undefined
              ? []
              : [state.message]
            : signInLines(state.signIn),
        ).pipe(Effect.andThen(carryOn));
      case "needs-account": {
        const accounts = state.accounts ?? [];
        if (Option.isSome(input.account) && !accountChosen) {
          accountChosen = true;
          return input.setup.chooseAccount(input.account.value).pipe(
            Effect.mapError((error) => new QuickConnectSetupError({ detail: error.message })),
            Effect.andThen(carryOn),
          );
        }
        return stop(
          [
            "Your Cloudflare sign-in has several accounts. Run this again with --account <id>:",
            ...accounts.map((account) => `  ${account.id}  ${account.name}`),
          ].join("\n"),
        );
      }
      case "needs-subdomain":
        return stop(
          `${state.message ?? "Your Cloudflare account needs a workers.dev address first."} Then run this command again.`,
        );
      case "succeeded":
        return Effect.succeedSome("ready" as const);
      case "unreachable":
        return state.problem === "credential-rejected"
          ? stop(withDetails(state, "The relay does not accept this computer's secret."))
          : say([state.message ?? "The relay's address is not answering yet."]).pipe(
              Effect.as(Option.some("waiting" as const)),
            );
      case "failed":
      case "remove-failed":
        return stop(withDetails(state, "Quick connect setup failed. Try again."));
      case "idle":
        return stop("Quick connect setup stopped. Try again.");
    }
  };

  const outcome = yield* input.setup.changes.pipe(
    Stream.mapEffect(onState),
    Stream.filterMap(
      Option.match({
        onNone: () => Result.failVoid,
        onSome: Result.succeed,
      }),
    ),
    Stream.runHead,
  );
  if (Option.isNone(outcome)) return yield* stop("Quick connect setup stopped. Try again.");
  return outcome.value;
});

const accountFlag = Flag.String("account").pipe(
  Flag.withDescription(
    "Cloudflare account id for the relay, when your sign-in reaches several accounts.",
  ),
  Flag.optional,
);

const ttlFlag = Flag.String("ttl").pipe(
  Flag.withSchema(DurationFromString),
  Flag.withDescription("How long the pairing code works, for example `5m`. Defaults to 5 minutes."),
  Flag.optional,
);

export const quickConnectCommand = Command.make("quick-connect", {
  baseDir: baseDirFlag,
  scopes: authScopesFlag(AuthStandardClientScopes),
  ttl: ttlFlag,
  account: accountFlag,
}).pipe(
  Command.withDescription(
    "Set up Quick connect on your own Cloudflare account if needed, then print a pairing code for a phone or another computer.",
  ),
  Command.withHandler((flags) =>
    Effect.gen(function* () {
      const cliLogLevel = yield* GlobalFlag.LogLevel;
      const logLevel = Option.getOrElse(cliLogLevel, () => "Warn" as const);

      // The running server is what connects to the relay, so without one there
      // is nothing to pair with: found first, before anything is deployed.
      const target = yield* discoverPairTarget(Option.getOrUndefined(flags.baseDir));
      const config = yield* makePairServerConfig({ target, logLevel });

      const waiting = yield* Effect.gen(function* () {
        const settingsAccess = yield* settingsFileRelayAccess(config.settingsPath);
        const setup = yield* RelaySetup.makeForHome(settingsAccess);
        const secrets = yield* ServerSecretStore.ServerSecretStore;
        const stored = yield* settingsAccess.current;
        const hasSecret = yield* secrets.get(RELAY_HOST_SECRET_NAME).pipe(
          Effect.map(Option.isSome),
          Effect.orElseSucceed(() => false),
        );
        const plan = quickConnectPlan({ ...stored, hasSecret });
        if (plan === "ready") return false;
        yield* Console.log(
          plan === "new"
            ? "Setting up Quick connect on your Cloudflare account. This takes a minute or two."
            : "Turning Quick connect back on.",
        );
        yield* setup
          .start({ mode: plan })
          .pipe(Effect.mapError((error) => new QuickConnectSetupError({ detail: error.message })));
        const outcome = yield* followRelaySetup({
          setup,
          account: flags.account,
          print: (line) => Console.log(line),
        });
        return outcome === "waiting";
      }).pipe(
        Effect.scoped,
        Effect.provide(
          ServerSecretStore.layer.pipe(Layer.provideMerge(ServerConfig.layer(config))),
        ),
      );

      const issued = yield* mintPairingLink({
        config,
        scopes: flags.scopes,
        ttl: flags.ttl,
        label: Option.some("viewcode quick-connect"),
      });
      yield* Console.log(
        formatPairOutput({
          serverLabel: target.descriptor.label,
          origin: target.state.origin,
          pairingUrl: buildPairingUrl(yield* resolveRelayPairingBase(target), issued.credential),
          token: issued.credential,
          expiresAt: issued.expiresAt,
          notes: [
            "Scan the code in the ViewCode phone app (Add environment), or paste the pairing URL into Add environment on another computer. It works once.",
            ...(waiting
              ? [
                  "The relay is not answering yet, so this code may expire first. Run this command again for a new one.",
                ]
              : []),
          ],
        }),
      );
    }).pipe(Effect.provide(FetchHttpClient.layer)),
  ),
);
