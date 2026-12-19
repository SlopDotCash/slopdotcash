// spec/slopbot/valueInference.md, "Usage precedes retained output and explicit completion"
import { describe, expect, it } from "vitest";
import { openMemoryD1 } from "../src/sqliteD1.ts";

describe("memory D1 batch transaction", () => {
  it("refuses a statement that would end the batch transaction instead of committing part of the batch", async () => {
    const memory = openMemoryD1([{ file: "items.sql", sql: "CREATE TABLE items (id INTEGER PRIMARY KEY)" }]);
    const { database } = memory;
    try {
      for (const control of ["COMMIT", "ROLLBACK", "-- end it\nEND TRANSACTION", "/* end it */ commit"]) {
        await expect(
          database.batch([
            database.prepare("INSERT INTO items (id) VALUES (1)"),
            database.prepare(control),
            database.prepare("INSERT INTO items (id) VALUES (2)"),
          ]),
        ).rejects.toThrow("a D1 batch statement cannot control the batch transaction");
        const { results } = await database.prepare("SELECT id FROM items ORDER BY id").all();
        expect(results).toEqual([]);
      }

      await database.batch([database.prepare("INSERT INTO items (id) VALUES (1)"), database.prepare("INSERT INTO items (id) VALUES (2)")]);
      const { results } = await database.prepare("SELECT id FROM items ORDER BY id").all();
      expect(results).toEqual([{ id: 1 }, { id: 2 }]);
    } finally {
      memory.close();
    }
  });
});
