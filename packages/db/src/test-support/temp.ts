import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function createTempDir(): string {
  return mkdtempSync(join(tmpdir(), "hena-db-"));
}

export function removeTempDir(dir: string): void {
  rmSync(dir, { force: true, recursive: true });
}
