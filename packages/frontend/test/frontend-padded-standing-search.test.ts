import { describe, expect, it } from "vitest";
import { matching } from "../src/screens/points/standings.ts";
describe("padded standing search", () => {
  it("a padded standing search still finds its login", () => {
    const rows = [{ login: "Gondal" }, { login: "someone" }];
    expect(matching(rows, " gond ", (row) => row.login)).toEqual([{ login: "Gondal" }]);
    expect(matching(rows, "  ", (row) => row.login)).toEqual(rows);
    expect(matching(rows, "nobody", (row) => row.login)).toEqual([]);
  });
});
