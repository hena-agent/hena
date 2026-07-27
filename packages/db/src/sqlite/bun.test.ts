import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, assert, describe, it } from "vitest";

import { createTempDir, removeTempDir } from "../test-support/temp";
import { openConnection } from "./bun";

let tempDir: string | undefined;

afterEach(() => {
  if (tempDir !== undefined) {
    removeTempDir(tempDir);
    tempDir = undefined;
  }
});

describe("openConnection", () => {
  it("applies the concurrency pragmas", () => {
    const connection = openConnection(":memory:");

    const foreignKeys = connection.db.all(sql`PRAGMA foreign_keys`);
    const busyTimeout = connection.db.all(sql`PRAGMA busy_timeout`);

    assert.deepStrictEqual(foreignKeys, [{ foreign_keys: 1 }]);
    assert.deepStrictEqual(busyTimeout, [{ timeout: 5000 }]);
    connection.close();
  });

  it("uses WAL journaling and incremental auto-vacuum for file databases", () => {
    tempDir = createTempDir();
    const connection = openConnection(join(tempDir, "hena.db"));

    const journal = connection.db.all(sql`PRAGMA journal_mode`);
    const autoVacuum = connection.db.all(sql`PRAGMA auto_vacuum`);

    assert.deepStrictEqual(journal, [{ journal_mode: "wal" }]);
    assert.deepStrictEqual(autoVacuum, [{ auto_vacuum: 2 }]);
    connection.close();
  });

  it("commits work performed inside a transaction", () => {
    const connection = openConnection(":memory:");
    connection.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");

    const result = connection.transaction(() => {
      connection.exec("INSERT INTO t (id) VALUES (1)");
      return "done";
    });

    assert.strictEqual(result, "done");
    assert.deepStrictEqual(connection.db.all(sql`SELECT id FROM t`), [
      { id: 1 },
    ]);
    connection.close();
  });

  it("rolls back the transaction when the callback throws", () => {
    const connection = openConnection(":memory:");
    connection.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");

    assert.throws(() => {
      connection.transaction(() => {
        connection.exec("INSERT INTO t (id) VALUES (1)");
        throw new Error("boom");
      });
    }, "boom");

    assert.deepStrictEqual(connection.db.all(sql`SELECT id FROM t`), []);
    connection.close();
  });
});
