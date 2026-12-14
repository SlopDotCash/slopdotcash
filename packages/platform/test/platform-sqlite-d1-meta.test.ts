import { describe, expect, it } from "vitest";
import { openMemoryD1 } from "../src/sqliteD1.ts";

describe("openMemoryD1 meta.last_row_id", () => {
  it("reports only the row this statement inserted, in both branches", async () => {
    const { database } = openMemoryD1([
      { file: "t.sql", sql: "CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, v TEXT)" },
    ]);
    const insert = await database.prepare("INSERT INTO t (v) VALUES (?)").bind("a").run();
    expect(insert.meta).toEqual({ changes: 1, last_row_id: 1 });
    const second = await database.prepare("INSERT INTO t (v) VALUES (?)").bind("b").run();
    expect(second.meta).toEqual({ changes: 1, last_row_id: 2 });
    // An UPDATE or DELETE inserts nothing: the previous insert's id must not leak into their meta.
    const updateNone = await database.prepare("UPDATE t SET v = ? WHERE id = 99").bind("x").run();
    expect(updateNone.meta).toEqual({ changes: 0, last_row_id: 0 });
    const updateOne = await database.prepare("UPDATE t SET v = ? WHERE id = 1").bind("x").run();
    expect(updateOne.meta).toEqual({ changes: 1, last_row_id: 0 });
    const deleted = await database.prepare("DELETE FROM t WHERE id = 2").run();
    expect(deleted.meta).toEqual({ changes: 1, last_row_id: 0 });
    const deleteReturning = await database.prepare("DELETE FROM t WHERE id = 1 RETURNING id").all();
    expect(deleteReturning.meta).toEqual({ changes: 1, last_row_id: 0 });
    const third = await database.prepare("INSERT INTO t (v) VALUES (?)").bind("c").run();
    expect(third.meta).toEqual({ changes: 1, last_row_id: 3 });
    // An upsert that updates the existing row inserted nothing: no phantom id. One that inserts
    // reports its row.
    const upsertUpdate = await database
      .prepare("INSERT INTO t (id, v) VALUES (3, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v")
      .bind("e")
      .run();
    expect(upsertUpdate.meta).toEqual({ changes: 1, last_row_id: 0 });
    const upsertInsert = await database
      .prepare("INSERT INTO t (id, v) VALUES (4, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v")
      .bind("f")
      .run();
    expect(upsertInsert.meta).toEqual({ changes: 1, last_row_id: 4 });
    // A CTE-prefixed INSERT is still an insert, even when its explicit rowid repeats the previous one.
    await database.prepare("DELETE FROM t WHERE id = 4").run();
    const cteInsert = await database
      .prepare("WITH x AS (SELECT 4 AS id) INSERT INTO t (id, v) SELECT id, ? FROM x")
      .bind("d")
      .run();
    expect(cteInsert.meta).toEqual({ changes: 1, last_row_id: 4 });
  });
});
