import { spawnAndCollect } from "@t3tools/provider-core/server/snapshotProbe";
import { defineSecretProviderDriver } from "@t3tools/secret-provider-core/server/driver";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as ChildProcess from "effect/process/ChildProcess";

import {
  BUILT_IN_VAULT_FIELDS,
  parseVaultReference,
  secretsManagerDefinition,
  secretsManagerSecretId,
  vaultDefinition,
  type VaultReference,
} from "../shared/definition.ts";

// Long enough for a slow vault sync, short enough not to wedge a provider start.
const READ_TIMEOUT = Duration.seconds(45);

type Cli = "bws" | "bw";

const run = Effect.fn("BitwardenDriver.run")(function* (cli: Cli, args: ReadonlyArray<string>) {
  const spawnCommand = yield* resolveSpawnCommand(cli, args);
  return yield* spawnAndCollect(
    cli,
    ChildProcess.make(spawnCommand.command, spawnCommand.args, { shell: spawnCommand.shell }),
  );
});

// A secret is passed on verbatim; surrounding whitespace can be part of it.
const nonEmpty = (value: string | undefined) =>
  value !== undefined && value.trim().length > 0 ? value : undefined;

const BwsSecret = Schema.Struct({ value: Schema.String });
const decodeBwsOutput = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Union([BwsSecret, Schema.Array(BwsSecret)])),
);

/** `bws secret get` prints the secret object; some versions wrap it in an array. */
export function secretValueFromBwsOutput(stdout: string): string | undefined {
  const decoded = decodeBwsOutput(stdout);
  if (Option.isNone(decoded)) return undefined;
  const secret = Array.isArray(decoded.value) ? decoded.value[0] : decoded.value;
  return nonEmpty(secret?.value);
}

const BwItem = Schema.Struct({
  fields: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({ name: Schema.NullOr(Schema.String), value: Schema.NullOr(Schema.String) }),
      ),
    ),
  ),
});
const decodeBwItem = Schema.decodeUnknownOption(Schema.fromJsonString(BwItem));

/** A custom field's value from `bw get item` JSON; the first field with that exact name wins. */
export function customFieldFromBwItem(stdout: string, field: string): string | undefined {
  const decoded = decodeBwItem(stdout);
  if (Option.isNone(decoded)) return undefined;
  const match = decoded.value.fields?.find((candidate) => candidate.name === field);
  return nonEmpty(match?.value ?? undefined);
}

const isBuiltInField = (field: string): boolean =>
  (BUILT_IN_VAULT_FIELDS as ReadonlyArray<string>).includes(field);

const readFailed = (cli: Cli, stage: string, exitCode: number) =>
  Effect.logWarning(`Could not read secret from ${cli}`, { stage, exitCode }).pipe(
    Effect.as(undefined),
  );

const readSecretsManager = Effect.fn("BitwardenDriver.readSecretsManager")(function* (
  reference: string,
) {
  const secretId = secretsManagerSecretId(reference);
  if (secretId === undefined) return undefined;
  const result = yield* run("bws", ["secret", "get", secretId, "--output", "json"]);
  if (result.code !== 0) return yield* readFailed("bws", "secret get", result.code);
  return secretValueFromBwsOutput(result.stdout);
});

// `--nointeraction` makes a locked vault fail instead of waiting on a password prompt.
const readVault = Effect.fn("BitwardenDriver.readVault")(function* ({
  item,
  field,
}: VaultReference) {
  if (isBuiltInField(field)) {
    const result = yield* run("bw", ["get", field, item, "--raw", "--nointeraction"]);
    if (result.code !== 0) return yield* readFailed("bw", `get ${field}`, result.code);
    return nonEmpty(result.stdout);
  }
  const result = yield* run("bw", ["get", "item", item, "--raw", "--nointeraction"]);
  if (result.code !== 0) return yield* readFailed("bw", "get item", result.code);
  return customFieldFromBwItem(result.stdout, field);
});

const recover = <E extends { readonly _tag: string }, R>(
  cli: Cli,
  effect: Effect.Effect<string | undefined, E, R>,
) =>
  effect.pipe(
    Effect.catch((error) =>
      Effect.logWarning(`Could not run ${cli}`, { error: error._tag }).pipe(Effect.as(undefined)),
    ),
  );

/** One deadline for the whole batch; a reference not read by then is unreadable. */
const readAll = Effect.fn("BitwardenDriver.readAll")(function* <
  E extends { readonly _tag: string },
  R,
>(
  cli: Cli,
  references: ReadonlyArray<string>,
  readOne: (reference: string) => Effect.Effect<string | undefined, E, R>,
) {
  const values: Array<string | undefined> = references.map(() => undefined);
  const outcome = yield* Effect.forEach(
    references,
    (reference, index) =>
      recover(cli, readOne(reference)).pipe(
        Effect.map((value) => {
          values[index] = value;
        }),
      ),
    { discard: true },
  ).pipe(Effect.timeoutOption(READ_TIMEOUT));
  if (Option.isNone(outcome)) {
    yield* Effect.logWarning(`${cli} did not answer in time`, { references: references.length });
  }
  return values;
});

export const secretsManagerDriver = defineSecretProviderDriver({
  kind: secretsManagerDefinition.kind,
  definition: secretsManagerDefinition,
  read: (_config, references) => readAll("bws", references, readSecretsManager),
});

export const vaultDriver = defineSecretProviderDriver({
  kind: vaultDefinition.kind,
  definition: vaultDefinition,
  read: (_config, references) =>
    readAll("bw", references, (reference) => {
      const parsed = parseVaultReference(reference);
      return parsed === undefined ? Effect.undefined : readVault(parsed);
    }),
});
