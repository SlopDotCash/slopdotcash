import { describe, expect, it } from "vitest";
import { statements } from "../src/testing.ts";

describe("SQL statement splitter", () => {
  it('keeps a block comment from joining the tokens around it (spec/operations/release.md, "Every required check binds the same source and built artifact")', () => {
    expect(statements("CREATE/*x*/TABLE t (a INT); SELECT/*y*/1;")).toEqual(["CREATE TABLE t (a INT)", "SELECT 1"]);
  });
});
