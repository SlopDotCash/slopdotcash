// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("withoutAmounts currency-first amounts", () => {
  it("drops a sentence whose amount is written currency-first", () => {
    expect(withoutAmounts("We pay USD 500 monthly. We build tools.", undefined)).toBe("We build tools.");
    expect(withoutAmounts("Rewards are SLOP 1000 each. Tools for all.", "SLOP")).toBe("Tools for all.");
  });

  it("keeps a sentence that names a currency with no figure", () => {
    expect(withoutAmounts("USD support is great. Tools.", undefined)).toBe("USD support is great. Tools.");
    expect(withoutAmounts("We pay 500 USD monthly. We build tools.", undefined)).toBe("We build tools.");
  });
});
