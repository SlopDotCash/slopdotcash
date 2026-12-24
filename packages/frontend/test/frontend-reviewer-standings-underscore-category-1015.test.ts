import { describe, expect, it } from "vitest";
import { reviewerStandings } from "../src/projections/standings.ts";

const ledger = (category: string) =>
  [
    { category, actor: { id: "a1", login: "alice" }, points: 10, scoreThirds: 30 },
    { category: "substantive-review", actor: { id: "a1", login: "alice" }, points: 5, scoreThirds: 15 },
    { category: "merged_pull_request", actor: { id: "a1", login: "alice" }, points: 99, scoreThirds: 297 },
  ] as never;

describe("a reviewer category recorded with underscores", () => {
  it("still counts in reviewer standings", () => {
    expect(reviewerStandings(ledger("substantive_review"))).toEqual(reviewerStandings(ledger("substantive-review")));
    expect(reviewerStandings(ledger("substantive-review"))).toHaveLength(1);
    expect(reviewerStandings(ledger("substantive-review"))[0]?.reviewEventCount).toBe(2);
  });
});
