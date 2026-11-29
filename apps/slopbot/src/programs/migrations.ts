// spec/slopbot/valueInference.md, "Usage precedes retained output and explicit completion"
import type { SqlMigration } from "@repo/platform/sqliteD1";

const rawMigrations = import.meta.glob<string>("../../../../migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const qualificationMigrations: ReadonlyArray<SqlMigration> = Object.entries(rawMigrations)
  .map(([path, sql]) => ({ file: path.slice(path.lastIndexOf("/") + 1), sql }))
  .sort((left, right) => (left.file < right.file ? -1 : left.file > right.file ? 1 : 0));
