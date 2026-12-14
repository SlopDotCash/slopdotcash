// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { summaryHistory } from "../src/screens/points/standings.ts";

describe("summary history", () => {
  it("ranks no summary total naming no whole points", () => {
    const history = summaryHistory([
      { actor: { id: "1", login: "a" }, total: Number.NaN },
      { actor: { id: "2", login: "b" }, total: Number.POSITIVE_INFINITY },
      { actor: { id: "3", login: "c" }, total: 10.5 },
      { actor: { id: "4", login: "d" }, total: 30 },
    ]);
    expect(history.entries.map((entry) => entry.points)).toEqual([0, 0, 0, 30]);
    expect(history.members.map((member) => member.actor.login)).toEqual(["a", "b", "c", "d"]);
  });
});
