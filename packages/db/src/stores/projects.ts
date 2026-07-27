import { resolve } from "node:path";
import { asc, eq } from "drizzle-orm";

import { DbError } from "../errors";
import { newId } from "../ids";
import type { Project, ProjectTrust } from "../schema/projects";
import { projects } from "../schema/projects";
import type { HenaDatabase } from "../sqlite/bun";

export interface ProjectStore {
  open(path: string): Promise<Project>;
  get(id: string): Promise<Project | undefined>;
  list(): Promise<Project[]>;
  setTrust(id: string, trust: ProjectTrust): Promise<Project>;
}

export function createProjectStore(db: HenaDatabase): ProjectStore {
  async function findByPath(path: string): Promise<Project | undefined> {
    const rows = await db
      .select()
      .from(projects)
      .where(eq(projects.path, path))
      .limit(1);
    return rows[0];
  }

  return {
    async open(path: string): Promise<Project> {
      const normalized = resolve(path);
      const existing = await findByPath(normalized);
      if (existing !== undefined) {
        return existing;
      }

      const now = Date.now();
      const project: Project = {
        id: newId("prj"),
        path: normalized,
        trust: "undecided",
        createdAt: now,
        updatedAt: now,
      };
      await db.insert(projects).values(project);
      return project;
    },

    async get(id: string): Promise<Project | undefined> {
      const rows = await db
        .select()
        .from(projects)
        .where(eq(projects.id, id))
        .limit(1);
      return rows[0];
    },

    async list(): Promise<Project[]> {
      const rows = await db.select().from(projects).orderBy(asc(projects.path));
      return rows;
    },

    async setTrust(id: string, trust: ProjectTrust): Promise<Project> {
      const rows = await db
        .update(projects)
        .set({ trust, updatedAt: Date.now() })
        .where(eq(projects.id, id))
        .returning();
      const updated = rows[0];
      if (updated === undefined) {
        throw new DbError("not-found", `project ${id} not found`);
      }
      return updated;
    },
  };
}
