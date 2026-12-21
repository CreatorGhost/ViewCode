import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { BUILD_MIGRATION_HEAD, checkMigrations, runMigrations } from "./Migrations.ts";
import { runViewCodeMigrations } from "./ViewCodeMigrations.ts";

// Startup checks the ledger before runMigrations repairs it, on a connection that may be read-only.
it.effect("startup check accepts fork rows that older builds recorded at upstream ids", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runMigrations({ toMigrationInclusive: 54 });
    yield* runViewCodeMigrations();
    yield* sql`
      INSERT INTO effect_sql_migrations (migration_id, name)
      SELECT migration_id + 54, name FROM viewcode_sql_migrations WHERE migration_id <= 4
    `;
    yield* sql`DELETE FROM viewcode_sql_migrations`;

    assert.equal((yield* checkMigrations()).latest, 54);
    yield* runMigrations();
    assert.equal((yield* checkMigrations()).latest, BUILD_MIGRATION_HEAD);
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
