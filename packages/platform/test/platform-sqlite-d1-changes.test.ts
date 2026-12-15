import { describe, expect, it } from "vitest";
import { openMemoryD1 } from "../src/sqliteD1.ts";

const migrations = [{
  file: "0001.sql",
  sql: `
    CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT);
    CREATE TABLE audit (id INTEGER);
    CREATE TRIGGER t_insert AFTER INSERT ON t BEGIN
      INSERT INTO audit VALUES (NEW.id);
      INSERT INTO audit VALUES (NEW.id + 100);
    END;
    CREATE TRIGGER t_update AFTER UPDATE ON t BEGIN
      INSERT INTO audit VALUES (NEW.id + 200);
    END;
  `,
}];

describe("memory D1 changes", () => {
  it("counts a returning statement's own rows, not its trigger's", async () => {
    const memory = openMemoryD1(migrations);
    try {
      const inserted = await memory.database.prepare("INSERT INTO t (v) VALUES (?) RETURNING id").bind("a").all();
      expect(inserted.results).toEqual([{ id: 1 }]);
      expect(inserted.meta.changes).toBe(1);

      const ran = await memory.database.prepare("INSERT INTO t (v) VALUES (?) RETURNING id").bind("b").run();
      expect(ran.meta.changes).toBe(1);

      const updated = await memory.database.prepare("UPDATE t SET v = ? WHERE id = 1 RETURNING id").bind("z").all();
      expect(updated.meta.changes).toBe(1);
    } finally {
      memory.close();
    }
  });

  it("counts nothing for a read or a statement that wrote no row", async () => {
    const memory = openMemoryD1(migrations);
    try {
      await memory.database.prepare("INSERT INTO t (v) VALUES (?)").bind("a").run();
      const read = await memory.database.prepare("SELECT id FROM t").all();
      expect(read.meta).toEqual({ changes: 0, last_row_id: 0 });
      const ignored = await memory.database.prepare("INSERT OR IGNORE INTO t (id, v) VALUES (1, ?) RETURNING id").bind("x").all();
      expect(ignored.results).toEqual([]);
      expect(ignored.meta.changes).toBe(0);
    } finally {
      memory.close();
    }
  });
});
