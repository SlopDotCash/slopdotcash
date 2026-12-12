import { mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrationsDir } from "@repo/platform/testing/paths";

export interface SplitMigrations {
  readonly before: string;
  readonly from: string;
  close(): Promise<void>;
}

export async function migrationsSplitAt(file: string): Promise<SplitMigrations> {
  const names = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql")).sort();
  const before = await mkdtemp(join(tmpdir(), "migrations-before-"));
  const from = await mkdtemp(join(tmpdir(), "migrations-from-"));
  for (const name of names) await symlink(join(migrationsDir, name), join(name < file ? before : from, name));
  return {
    before,
    from,
    close: async () => {
      await rm(before, { recursive: true, force: true });
      await rm(from, { recursive: true, force: true });
    },
  };
}
