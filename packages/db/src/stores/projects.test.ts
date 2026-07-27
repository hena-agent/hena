import { afterEach, assert, beforeEach, describe, it } from "vitest";

import { DbError } from "../errors";
import type { Connection } from "../sqlite/bun";
import { openTestConnection } from "../test-support/db";
import type { ProjectStore } from "./projects";
import { createProjectStore } from "./projects";

let connection: Connection;
let projects: ProjectStore;

beforeEach(() => {
  connection = openTestConnection();
  projects = createProjectStore(connection.db);
});

afterEach(() => {
  connection.close();
});

describe("ProjectStore.open", () => {
  it("creates a project with undecided trust", async () => {
    const project = await projects.open("/work/app");

    assert.strictEqual(project.path, "/work/app");
    assert.strictEqual(project.trust, "undecided");
    assert.isTrue(project.id.startsWith("prj_"));
    assert.strictEqual(project.createdAt, project.updatedAt);
  });

  it("returns the existing project for a path already opened", async () => {
    const first = await projects.open("/work/app");
    const second = await projects.open("/work/app");

    assert.strictEqual(second.id, first.id);
    assert.strictEqual((await projects.list()).length, 1);
  });

  it("normalizes relative paths against the cwd", async () => {
    const project = await projects.open("./fixture-project");

    assert.strictEqual(project.path, `${process.cwd()}/fixture-project`);
  });

  it("treats a relative and absolute spelling as the same project", async () => {
    const absolute = await projects.open(`${process.cwd()}/fixture-project`);
    const relative = await projects.open("./fixture-project");

    assert.strictEqual(relative.id, absolute.id);
  });
});

describe("ProjectStore.get", () => {
  it("returns the stored project", async () => {
    const created = await projects.open("/work/app");

    assert.deepStrictEqual(await projects.get(created.id), created);
  });

  it("returns undefined for an unknown id", async () => {
    assert.isUndefined(await projects.get("prj_missing"));
  });
});

describe("ProjectStore.list", () => {
  it("returns every project ordered by path", async () => {
    await projects.open("/work/b");
    await projects.open("/work/a");

    const paths = (await projects.list()).map((project) => project.path);

    assert.deepStrictEqual(paths, ["/work/a", "/work/b"]);
  });
});

describe("ProjectStore.setTrust", () => {
  it("persists the trust decision", async () => {
    const created = await projects.open("/work/app");

    const updated = await projects.setTrust(created.id, "trusted");

    assert.strictEqual(updated.trust, "trusted");
    assert.strictEqual((await projects.get(created.id))?.trust, "trusted");
  });

  it("rejects an unknown project", async () => {
    let caught: unknown;
    try {
      await projects.setTrust("prj_missing", "trusted");
    } catch (error) {
      caught = error;
    }

    assert.instanceOf(caught, DbError);
    assert.strictEqual(caught.code, "not-found");
  });
});
