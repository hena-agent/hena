import { sql } from "drizzle-orm";

import { DbError } from "../errors";
import type { Connection } from "../sqlite/bun";

export interface Migration {
  readonly id: string;
  readonly sql: string;
}

const journalDdl =
  "CREATE TABLE IF NOT EXISTS migrations (id TEXT PRIMARY KEY, completed_at INTEGER NOT NULL)";

function appliedIds(connection: Connection): string[] {
  const rows = connection.db.all<{ id: string }>(
    sql`SELECT id FROM migrations ORDER BY id`,
  );
  return rows.map((row) => row.id);
}

function assertKnown(applied: string[], known: Set<string>): void {
  const unknown = applied.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new DbError(
      "migration-from-newer-version",
      `database was migrated by a newer hena (unknown migrations: ${unknown.join(", ")})`,
    );
  }
}

export function applyMigrations(
  connection: Connection,
  migrations: readonly Migration[],
): void {
  connection.exec(journalDdl);
  const applied = appliedIds(connection);
  assertKnown(applied, new Set(migrations.map((migration) => migration.id)));

  const done = new Set(applied);
  for (const migration of migrations) {
    if (done.has(migration.id)) {
      continue;
    }
    connection.transaction(() => {
      connection.exec(migration.sql);
      connection.db.run(
        sql`INSERT INTO migrations (id, completed_at) VALUES (${migration.id}, ${Date.now()})`,
      );
    });
  }
}
