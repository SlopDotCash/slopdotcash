// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { matching, periodTotal, standingRows } from "../src/screens/points/standings.ts";

const history = {
  members: [{ actor: { id: "999999999", login: "alice" }, logins: ["alice"], awards: [] }],
  entries: [{ actor: 0, period: 1, points: 5 }],
  merged: [{ actor: 0, period: 1, points: 2 }],
  collectedThrough: null,
} as never;
const nowMs = Date.parse("2026-12-22T00:00:00.000Z");

describe("standings recording spelling", () => {
  it("finds a padded search the same as an ordinary one", () => {
    expect(matching([{ login: " Alice " }], "  ALI ", (row) => row.login)).toEqual([{ login: " Alice " }]);
    expect(periodTotal(history, " Lifetime " as never, nowMs)).toBe(periodTotal(history, "lifetime", nowMs));
    expect(standingRows(history, " LIFETIME " as never, nowMs, " Merged " as never)).toEqual(standingRows(history, "lifetime", nowMs, "merged"));
  });

  it("still finds an ordinary search as before", () => {
    expect(matching([{ login: "alice" }, { login: "bob" }], "ali", (row) => row.login)).toEqual([{ login: "alice" }]);
    expect(matching([{ login: "alice" }], "carol", (row) => row.login)).toEqual([]);
  });
});
