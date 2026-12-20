// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("owner amount named before its number or with a padded symbol", () => {
  it("drops an amount whose currency is named first", () => {
    expect(withoutAmounts("We pay USDC 5,000 monthly. Bring your own tools.", undefined)).toBe("Bring your own tools.");
    expect(withoutAmounts("The pool holds SLOP 5000 this month. Reviews are weekly.", "SLOP")).toBe("Reviews are weekly.");
  });

  it("reads a symbol recorded padded or with its dollar sign", () => {
    expect(withoutAmounts("Earn 5000 SLOP here. Say hello first.", " $SLOP ")).toBe("Say hello first.");
    expect(withoutAmounts("No amounts here. Just words.", "  ")).toBe("No amounts here. Just words.");
  });
});
