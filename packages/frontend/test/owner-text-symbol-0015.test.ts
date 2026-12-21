// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("owner text amount ticker spelling", () => {
  it("removes an amount stated in a padded or dollar-prefixed ticker", () => {
    expect(withoutAmounts("We hold 100 SLOP for this. Thank you.", " SLOP ")).toBe("Thank you.");
    expect(withoutAmounts("We hold 100 SLOP for this. Thank you.", "$SLOP")).toBe("Thank you.");
  });

  it("still keeps text that states no amount", () => {
    expect(withoutAmounts("Thank you for merging.", "SLOP")).toBe("Thank you for merging.");
    expect(withoutAmounts("We hold 100 SLOP for this. Thank you.", undefined)).toBe("We hold 100 SLOP for this. Thank you.");
  });
});
