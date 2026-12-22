// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeRatesOf } from "../src/screens/fee/record.ts";

const rates = { schema: "slop-submission-fee-rate-v1", rate: { slopPerUsd: "2" }, previous: null };

describe("fee rates recording spelling", () => {
  it("reads padded published rates the same as ordinary ones", () => {
    const padded = { schema: " slop-submission-fee-rate-v1 ", rate: { slopPerUsd: " 2 " }, previous: null };
    expect(feeRatesOf(padded)).toEqual(feeRatesOf(rates));
    expect(feeRatesOf(rates)).toBeDefined();
  });

  it("still reads a rate that is not a number as none", () => {
    expect(feeRatesOf({ ...rates, rate: { slopPerUsd: " not-a-rate " } })).toBeUndefined();
  });
});
