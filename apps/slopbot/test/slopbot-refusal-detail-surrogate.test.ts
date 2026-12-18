// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { detailLimit, rejectionDetail } from "../src/route/refusal.ts";

describe("a refusal detail cut to the detail limit", () => {
  it("drops a character the cut would split instead of leaving a lone surrogate", () => {
    const detail = rejectionDetail({}, {}, () => `${"a".repeat(detailLimit - 1)}\u{1f600}${"b".repeat(10)}`);
    expect(detail).toBe("a".repeat(detailLimit - 1));
    expect(detail.isWellFormed()).toBe(true);
  });

  it("keeps a character that ends exactly at the detail limit", () => {
    const detail = rejectionDetail({}, {}, () => `${"a".repeat(detailLimit - 2)}\u{1f600}${"b".repeat(10)}`);
    expect(detail).toBe(`${"a".repeat(detailLimit - 2)}\u{1f600}`);
    expect(detail.length).toBe(detailLimit);
  });
});
