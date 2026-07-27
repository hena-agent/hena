import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, assert, beforeEach, describe, it, vi } from "vitest";

import { openDb } from "./index";
import { createTempDir, removeTempDir } from "./test-support/temp";

let tempDir: string;

beforeEach(() => {
  tempDir = createTempDir();
});

afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDir(tempDir);
});

describe("openDb", () => {
  it("opens an in-memory database with migrations applied", async () => {
    const db = await openDb({ dbPath: ":memory:" });

    const project = await db.projects.open("/work/app");

    assert.strictEqual(project.trust, "undecided");
    db.close();
  });

  it("creates the data directory and database file on disk", async () => {
    const dataDir = join(tempDir, "nested", "hena");
    const db = await openDb({ dataDir });

    assert.isTrue(existsSync(join(dataDir, "hena.db")));
    db.close();
  });

  it("suffixes the file name for non-release channels", async () => {
    const db = await openDb({ channel: "dev", dataDir: tempDir });

    assert.isTrue(existsSync(join(tempDir, "hena-dev.db")));
    assert.isFalse(existsSync(join(tempDir, "hena.db")));
    db.close();
  });

  it("honours the HENA_DATA_DIR environment override", async () => {
    vi.stubEnv("HENA_DATA_DIR", tempDir);

    const db = await openDb();

    assert.isTrue(existsSync(join(tempDir, "hena.db")));
    db.close();
  });

  it("persists data across reopens of the same file", async () => {
    const first = await openDb({ dataDir: tempDir });
    const created = await first.projects.open("/work/app");
    first.close();

    const second = await openDb({ dataDir: tempDir });
    const reopened = await second.projects.get(created.id);

    assert.deepStrictEqual(reopened, created);
    second.close();
  });
});
