// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { matching } from "../src/screens/points/standings.ts";

const rows = [{ login: "alice" }, { login: "bob" }];

describe("standings search query", () => {
  it("shows everyone for a blank query and finds a padded login", () => {
    expect(matching(rows, "   ", (row) => row.login)).toEqual(rows);
    expect(matching(rows, " ALI ", (row) => row.login)).toEqual([{ login: "alice" }]);
  });

  it("still matches an ordinary query", () => {
    expect(matching(rows, "bob", (row) => row.login)).toEqual([{ login: "bob" }]);
    expect(matching(rows, "carol", (row) => row.login)).toEqual([]);
  });
});
