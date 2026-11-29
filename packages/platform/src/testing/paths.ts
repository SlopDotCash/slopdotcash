// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { SqlMigration } from "../sqliteD1.ts";

export const repoRoot = resolve(import.meta.dirname, "../../../..");
export const migrationsDir = join(repoRoot, "migrations");
export const frozenManifest = join(repoRoot, "frozen.json");

/** The number of migration files migrate() applies. */
export function migrationCount(): number {
  return readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).length;
}

/** @throws {Error} */
export function readMigrations(): ReadonlyArray<SqlMigration> {
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => ({ file, sql: readFileSync(join(migrationsDir, file), "utf8") }));
}
