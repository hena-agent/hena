import { sql } from "drizzle-orm";
import { assert, describe, it } from "vitest";

import { DbError } from "../errors";
import type { Connection } from "../sqlite/bun";
import { openConnection } from "../sqlite/bun";
import { applyMigrations } from "./runner";

function tableNames(connection: Connection): string[] {
  const rows = connection.db.all<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`,
  );
  return rows.map((row) => row.name);
}

function appliedIds(connection: Connection): string[] {
  const rows = connection.db.all<{ id: string }>(
    sql`SELECT id FROM migrations ORDER BY id`,
  );
  return rows.map((row) => row.id);
}

describe("applyMigrations", () => {
  it("applies pending migrations and records them in the journal", () => {
    const connection = openConnection(":memory:");

    applyMigrations(connection, [
      { id: "0001_a", sql: "CREATE TABLE a (id INTEGER PRIMARY KEY)" },
      { id: "0002_b", sql: "CREATE TABLE b (id INTEGER PRIMARY KEY)" },
    ]);

    assert.deepStrictEqual(tableNames(connection), ["a", "b", "migrations"]);
    assert.deepStrictEqual(appliedIds(connection), ["0001_a", "0002_b"]);
    connection.close();
  });

  it("is idempotent across repeated runs", () => {
    const connection = openConnection(":memory:");
    const migrations = [
      { id: "0001_a", sql: "CREATE TABLE a (id INTEGER PRIMARY KEY)" },
    ];

    applyMigrations(connection, migrations);
    applyMigrations(connection, migrations);

    assert.deepStrictEqual(appliedIds(connection), ["0001_a"]);
    connection.close();
  });

  it("applies only the migrations that are still pending", () => {
    const connection = openConnection(":memory:");
    const first = { id: "0001_a", sql: "CREATE TABLE a (id INTEGER)" };

    applyMigrations(connection, [first]);
    applyMigrations(connection, [
      first,
      { id: "0002_b", sql: "CREATE TABLE b (id INTEGER)" },
    ]);

    assert.deepStrictEqual(appliedIds(connection), ["0001_a", "0002_b"]);
    connection.close();
  });

  it("refuses to run against a database migrated by a newer hena", () => {
    const connection = openConnection(":memory:");
    applyMigrations(connection, [
      { id: "0001_a", sql: "CREATE TABLE a (id INTEGER)" },
      { id: "0002_from_the_future", sql: "CREATE TABLE b (id INTEGER)" },
    ]);

    let caught: unknown;
    try {
      applyMigrations(connection, [
        { id: "0001_a", sql: "CREATE TABLE a (id INTEGER)" },
      ]);
    } catch (error) {
      caught = error;
    }

    assert.instanceOf(caught, DbError);
    assert.strictEqual(caught.code, "migration-from-newer-version");
    assert.include(caught.message, "0002_from_the_future");
    connection.close();
  });

  it("rolls back a failing migration and leaves the journal untouched", () => {
    const connection = openConnection(":memory:");

    assert.throws(() => {
      applyMigrations(connection, [
        {
          id: "0001_bad",
          sql: "CREATE TABLE a (id INTEGER); INSERT INTO missing VALUES (1)",
        },
      ]);
    });

    assert.deepStrictEqual(tableNames(connection), ["migrations"]);
    assert.deepStrictEqual(appliedIds(connection), []);
    connection.close();
  });
});
