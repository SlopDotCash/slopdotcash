// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { reviewerStandings } from "../src/projections/standings.ts";

const ledger = (pad: boolean) =>
  [
    { category: pad ? " Substantive-Review " : "substantive-review", actor: { id: pad ? " a1 " : "a1", login: pad ? " alice " : "alice" }, points: 10, scoreThirds: 30 },
    { category: "substantive-review", actor: { id: "a1", login: "alice" }, points: 5, scoreThirds: 15 },
    { category: "merged-pull-request", actor: { id: "a1", login: "alice" }, points: 99, scoreThirds: 297 },
  ] as never;

describe("reviewer standing spelling", () => {
  it("counts a padded review for the same reviewer as an ordinary one", () => {
    expect(reviewerStandings(ledger(true))).toEqual(reviewerStandings(ledger(false)));
    expect(reviewerStandings(ledger(false))).toHaveLength(1);
    expect(reviewerStandings(ledger(false))[0]?.reviewEventCount).toBe(2);
  });
});
