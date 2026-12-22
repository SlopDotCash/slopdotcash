// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { stillDue, type FeeWay, type ShownRecord } from "../src/screens/fee/record.ts";

const token = `0x${"1".repeat(40)}`;
const way = (network: string, amount: string): FeeWay => ({
  network, chainId: 8453, contract: `0x${"2".repeat(40)}`, token, symbol: "USDC", decimals: 6,
  amount, minimumAccepted: amount, keptTo: `0x${"3".repeat(40)}`, kind: "stable",
});
const fresh = (due: ReadonlyArray<FeeWay>): ShownRecord => ({
  item: `0x${"a".repeat(64)}`, stableMinor: "2000000", due, solana: null,
  slopWithheld: false, paid: null, outcome: null, resolveTransaction: null,
});

describe("still due recording spelling", () => {
  it("reads a padded fresh way the same as an ordinary one", () => {
    expect(stillDue(fresh([way(" Base ", " 2000000 ")]), way("base", "2000000"))).toBe(stillDue(fresh([way("base", "2000000")]), way("base", "2000000")));
    expect(stillDue(fresh([way("base", "2000000")]), way("base", "2000000"))).toBe(true);
  });

  it("still reads a way whose amount has changed as no longer due", () => {
    expect(stillDue(fresh([way(" Base ", " 3000000 ")]), way("base", "2000000"))).toBe(false);
  });
});
