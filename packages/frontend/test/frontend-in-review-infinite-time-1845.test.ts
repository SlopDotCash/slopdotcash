// spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"
import { describe, expect, it } from "vitest";
import { inReview } from "../src/screens/prizes/text.ts";
const potOf = (reviewEndsAt: number) =>
  ({ chain: { objectionUsed: false, split: { voided: false, objected: false, committedChunks: 0, reviewEndsAt } } }) as never;
describe("in review infinite time", () => {
  it("never reads as in review for an infinite time", () => {
    expect(inReview(potOf(Number.POSITIVE_INFINITY), 100)).toBe(false);
    expect(inReview(potOf(200), Number.NEGATIVE_INFINITY)).toBe(false);
    expect(inReview(potOf(Number.NaN), 100)).toBe(false);
    expect(inReview(potOf(200), Number.NaN)).toBe(false);
  });
  it("still reads an ordinary review as before", () => {
    expect(inReview(potOf(200), 100)).toBe(true);
    expect(inReview(potOf(200), 200)).toBe(false);
  });
});
