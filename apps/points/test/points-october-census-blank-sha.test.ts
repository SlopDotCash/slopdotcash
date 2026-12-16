import { describe, expect, it } from "vitest";
import { slopOctoberCensusText } from "../src/rewardWeights/slopOctoberCensus.ts";
const merge = (acceptedSha: string, number = 1) => [{
  id: "PR_1", number, headSha: "a".repeat(40), mergedAt: "2026-10-02T00:00:00.000Z", acceptedSha,
}];
const census = (acceptedSha: string, number = 1) => slopOctoberCensusText(
  "SlopDotCash/slopdotcash", "R_1", "2026-10-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z",
  merge(acceptedSha, number), [],
);
describe("october census", () => {
  it("a blank accepted sha or impossible number is not a census merge", () => {
    expect(() => census("")).toThrow();
    expect(() => census("b".repeat(40), 0)).toThrow();
  });
  it("a named merge is written as written", () => {
    expect(census("b".repeat(40))).toContain('"number":1');
  });
});
