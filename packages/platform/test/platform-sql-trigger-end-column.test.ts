
import { describe, expect, it } from "vitest";
import { statements } from "../src/testing.ts";
describe("sql trigger end column", () => {
  it("a trigger body assigning a column named end stays one statement", () => {
    const sql = "CREATE TRIGGER trg AFTER INSERT ON t BEGIN UPDATE t SET end='x'; SELECT 1; END; SELECT 2;";
    expect(statements(sql)).toHaveLength(2);
    expect(statements("CREATE TABLE t (x TEXT); SELECT 1;")).toHaveLength(2);
  });
});
