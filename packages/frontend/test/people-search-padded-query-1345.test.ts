import { describe, expect, it } from "vitest";
import { matching } from "../src/screens/points/standings.ts";

describe("matching", () => {
  it("matches a login for a padded query", () => {
    const rows = [{ login: "Alice" }, { login: "bob" }];
    expect(matching(rows, "  ali ", (row) => row.login)).toEqual([{ login: "Alice" }]);
  });
  it("still matches unpadded and refuses a non-match", () => {
    const rows = [{ login: "Alice" }];
    expect(matching(rows, "ALI", (row) => row.login)).toHaveLength(1);
    expect(matching(rows, "carol", (row) => row.login)).toHaveLength(0);
  });
});
