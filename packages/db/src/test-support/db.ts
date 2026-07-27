import { migrations } from "../migrate/migrations";
import { applyMigrations } from "../migrate/runner";
import type { Connection } from "../sqlite/bun";
import { openConnection } from "../sqlite/bun";

export function openTestConnection(): Connection {
  const connection = openConnection(":memory:");
  applyMigrations(connection, migrations);
  return connection;
}
