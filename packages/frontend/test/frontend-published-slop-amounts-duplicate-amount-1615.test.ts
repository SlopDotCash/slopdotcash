// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { publishedSlopAmounts } from "../src/screens/fee/record.ts";
describe("published SLOP amounts", () => {
  it("publishes one amount when the rate is unchanged", () => {
    const amounts = publishedSlopAmounts("2000000", { current: "2", previous: "2" });
    expect(amounts).toHaveLength(1);
    expect(amounts).toEqual(publishedSlopAmounts("2000000", { current: "2", previous: null }));
  });
  it("still publishes both amounts when the rate changed", () => {
    const amounts = publishedSlopAmounts("2000000", { current: "2", previous: "1" });
    expect(amounts).toHaveLength(2);
    expect(amounts[0]?.amount).not.toBe(amounts[1]?.amount);
  });
});
