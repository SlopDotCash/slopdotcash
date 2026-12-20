// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { describe, expect, it } from "vitest";
import { migrationCount, readMigrations } from "../src/testing/paths.ts";

describe("migration files", () => {
  it("counts exactly the migrations it reads, each a .sql file", () => {
    const migrations = readMigrations();
    expect(migrations.length).toBeGreaterThan(0);
    expect(migrationCount()).toBe(migrations.length);
    expect(migrations.every(({ file }) => file.toLowerCase().endsWith(".sql"))).toBe(true);
  });
});
