import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { migrations } from "./migrate/migrations";
import { applyMigrations } from "./migrate/runner";
import { databaseFileName, resolveDataDir } from "./paths";
import { openConnection } from "./sqlite/bun";
import type { ProjectStore } from "./stores/projects";
import { createProjectStore } from "./stores/projects";

export type { DbErrorCode } from "./errors";
export { DbError } from "./errors";
export type { Project, ProjectTrust } from "./schema/projects";
export type { ProjectStore } from "./stores/projects";

export interface OpenDbOptions {
  dataDir?: string;
  dbPath?: string;
  channel?: string;
}

export interface HenaDb {
  readonly projects: ProjectStore;
  close(): void;
}

async function resolveDatabasePath(options: OpenDbOptions): Promise<string> {
  if (options.dbPath !== undefined) {
    return options.dbPath;
  }

  const dataDir =
    options.dataDir ??
    resolveDataDir({
      env: process.env,
      homeDir: homedir(),
      platform: process.platform,
    });
  await mkdir(dataDir, { recursive: true });
  return join(dataDir, databaseFileName(options.channel));
}

export async function openDb(options: OpenDbOptions = {}): Promise<HenaDb> {
  const connection = openConnection(await resolveDatabasePath(options));
  applyMigrations(connection, migrations);

  return {
    projects: createProjectStore(connection.db),
    close: (): void => {
      connection.close();
    },
  };
}
