import { describe, expect, it } from "vitest";
import { openMemoryD1 } from "../src/sqliteD1.ts";

describe("openMemoryD1 reset", () => {
  it("discards an open transaction and restores the snapshot instead of breaking the fake", async () => {
    const memory = openMemoryD1([
      { file: "1.sql", sql: "CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t (v) VALUES ('seed');" },
    ]);
    try {
      await memory.database.exec("BEGIN");
      await memory.database.prepare("INSERT INTO t (v) VALUES ('outer')").run();
      memory.reset();
      const rows = await memory.database.prepare("SELECT v FROM t ORDER BY id").all();
      expect(rows.results).toEqual([{ v: "seed" }]);
      await memory.database.prepare("INSERT INTO t (v) VALUES ('after')").run();
      const after = await memory.database.prepare("SELECT v FROM t ORDER BY id").all();
      expect(after.results).toEqual([{ v: "seed" }, { v: "after" }]);
    } finally {
      memory.close();
    }
  });
});
