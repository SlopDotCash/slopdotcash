// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { SqlMigration } from "../sqliteD1.ts";

export const repoRoot = resolve(import.meta.dirname, "../../../..");
export const migrationsDir = join(repoRoot, "migrations");
export const frozenManifest = join(repoRoot, "frozen.json");

function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((name) => name.toLowerCase().endsWith(".sql") && statSync(join(migrationsDir, name)).isFile())
    .sort();
}

export function migrationCount(): number {
  return migrationFiles().length;
}

/** @throws {Error} */
export function readMigrations(): ReadonlyArray<SqlMigration> {
  return migrationFiles().map((file) => ({ file, sql: readFileSync(join(migrationsDir, file), "utf8") }));
}
