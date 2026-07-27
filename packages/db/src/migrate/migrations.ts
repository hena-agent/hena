import type { Migration } from "./runner";

const initSql = `
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  trust TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

export const migrations: readonly Migration[] = [
  { id: "0001_init", sql: initSql },
];
