import { Database } from "bun:sqlite";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";

export type HenaDatabase = BunSQLiteDatabase;

export interface Connection {
  readonly db: HenaDatabase;
  exec(statements: string): void;
  transaction<T>(run: () => T): T;
  close(): void;
}

const pragmas = [
  "PRAGMA auto_vacuum = INCREMENTAL",
  "PRAGMA journal_mode = WAL",
  "PRAGMA synchronous = NORMAL",
  "PRAGMA busy_timeout = 5000",
  "PRAGMA foreign_keys = ON",
];

export function openConnection(path: string): Connection {
  const client = new Database(path, { create: true });
  for (const pragma of pragmas) {
    client.run(pragma);
  }

  return {
    db: drizzle(client),
    exec: (statements: string): void => {
      client.run(statements);
    },
    transaction: <T>(run: () => T): T => client.transaction(run).immediate(),
    close: (): void => {
      client.close();
    },
  };
}
