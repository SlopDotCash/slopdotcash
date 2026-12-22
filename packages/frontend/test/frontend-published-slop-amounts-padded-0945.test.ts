// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { publishedSlopAmounts } from "../src/screens/fee/record.ts";

describe("published SLOP amounts recording spelling", () => {
  it("reads padded published amounts the same as ordinary ones", () => {
    const ordinary = publishedSlopAmounts("2000000", { current: "2", previous: "1" });
    expect(publishedSlopAmounts(" 2000000 ", { current: " 2 ", previous: " 1 " })).toEqual(ordinary);
    expect(ordinary.length).toBeGreaterThan(0);
  });

  it("still reads a rate that is not a number as none", () => {
    expect(publishedSlopAmounts(" 2000000 ", { current: " not-a-rate ", previous: null })).toEqual([]);
  });
});
