import { describe, expect, it } from "vitest";
import { statements } from "../src/testing.ts";

describe("SQL statement splitting", () => {
  it("keeps a block comment as a token separator", () => {
    expect(statements("SELECT/**/1;")).toEqual(["SELECT 1"]);
    expect(statements("CREATE/**/TABLE t (x);")).toEqual(["CREATE TABLE t (x)"]);
  });

  it("keeps a trigger body together when a block comment separates CREATE and TRIGGER", () => {
    expect(statements("CREATE/**/TRIGGER t AFTER INSERT ON a BEGIN SELECT 1; SELECT 2; END; SELECT 3;")).toEqual([
      "CREATE TRIGGER t AFTER INSERT ON a BEGIN SELECT 1; SELECT 2; END",
      "SELECT 3",
    ]);
  });
});
