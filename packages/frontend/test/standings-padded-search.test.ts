// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { matching } from "../src/screens/points/standings.ts";

describe("searching standings by login", () => {
  const rows = [{ login: "OctoCat" }, { login: "hubot" }];

  it("finds a login however the search was padded", () => {
    expect(matching(rows, " octo ", (row) => row.login)).toEqual([{ login: "OctoCat" }]);
    expect(matching(rows, "octo", (row) => row.login)).toEqual([{ login: "OctoCat" }]);
    expect(matching(rows, "  ", (row) => row.login)).toEqual(rows);
    expect(matching(rows, "nobody", (row) => row.login)).toEqual([]);
  });
});
