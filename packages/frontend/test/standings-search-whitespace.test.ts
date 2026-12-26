// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { matching } from "../src/screens/points/standings.ts";

describe("standings search", () => {
  it("ignores whitespace around the login query, as the people directory does", () => {
    const rows = [{ login: "alice" }, { login: "bob" }];
    expect(matching(rows, " alice ", (row) => row.login)).toEqual([{ login: "alice" }]);
    expect(matching(rows, "  ", (row) => row.login)).toEqual(rows);
  });
});
