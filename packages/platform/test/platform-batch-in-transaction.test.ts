import { describe, expect, it } from "vitest";
import { openMemoryD1 } from "../src/sqliteD1.ts";
describe("batch in transaction",()=>{
  it("a batch inside an open transaction still runs", async ()=>{
    const { database, close } = openMemoryD1([]);
    await database.exec("CREATE TABLE t (n INTEGER)");
    await database.exec("BEGIN");
    await database.batch([database.prepare("INSERT INTO t VALUES (1)")]);
    await database.exec("COMMIT");
    const rows = await database.prepare("SELECT n FROM t").all();
    expect(rows.results).toEqual([{ n: 1 }]);
    close();
  });
});
