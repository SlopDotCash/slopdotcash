// spec/slopbot/valueInference.md, "Usage precedes retained output and explicit completion"
import { describe, expect, it } from "vitest";
import { openMemoryD1 } from "../src/sqliteD1.ts";

describe("memory D1 prepared statements", () => {
  it("refuses a second statement instead of silently dropping it (spec/slopbot/valueInference.md, \"Usage precedes retained output and explicit completion\")", async () => {
    const memory = openMemoryD1([{ file: "0001.sql", sql: "CREATE TABLE entries (value INTEGER NOT NULL);" }]);
    try {
      await expect(memory.database.prepare("INSERT INTO entries (value) VALUES (1); INSERT INTO entries (value) VALUES (2)").run()).rejects.toThrow(
        "unexpected multiple SQL statements in one prepared statement",
      );
      await expect(memory.database.batch([memory.database.prepare("INSERT INTO entries (value) VALUES (3); INSERT INTO entries (value) VALUES (4)")])).rejects.toThrow(
        "unexpected multiple SQL statements in one prepared statement",
      );
      const counted = await memory.database.prepare("SELECT count(*) AS count FROM entries").all();
      expect(counted.results).toEqual([{ count: 0 }]);

      await memory.database.prepare("INSERT INTO entries (value) VALUES (?); -- one statement\n").bind(5).run();
      const rows = await memory.database.prepare("SELECT value FROM entries").all();
      expect(rows.results).toEqual([{ value: 5 }]);
    } finally {
      memory.close();
    }
  });
});
