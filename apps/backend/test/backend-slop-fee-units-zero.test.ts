import { describe, expect, it } from "vitest";
import { slopFeeUnits } from "../src/client/submissionFeeKernels.ts";

describe("slopFeeUnits", () => {
  it('owes no fee units when a term is zero instead of dividing by it (spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change")', () => {
    expect(slopFeeUnits(100n, 100n, 100n, 0n)).toBe(0n);
    expect(slopFeeUnits(0n, 100n, 100n, 100n)).toBe(0n);
    expect(slopFeeUnits(100n, 0n, 100n, 100n)).toBe(0n);
    expect(slopFeeUnits(100n, 100n, 0n, 100n)).toBe(0n);
    expect(slopFeeUnits(-100n, 100n, 100n, 100n)).toBe(0n);
    expect(slopFeeUnits(1_000_000n, 1_000_000_000_000_000_000n, 10_000n, 1_000_000n)).toBe(1_000_000_000_000_000_000n);
  });
});
