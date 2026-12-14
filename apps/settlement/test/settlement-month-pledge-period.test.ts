// spec/settlement/monthPledges.md, "A finalized read reports no pledge support, or each month's pledge and the vault's open total"
import { describe, expect, it } from "vitest";
import { decodeMonthPledge } from "../src/chain/evm/actions.ts";

const answer = `0x${"0".repeat(63)}5${"0".repeat(63)}1`;

describe("month pledge decode", () => {
  it("refuses a period naming no real month", () => {
    expect(() => decodeMonthPledge(Number.NaN, answer)).toThrow(RangeError);
    expect(() => decodeMonthPledge(Number.POSITIVE_INFINITY, answer)).toThrow(RangeError);
    expect(() => decodeMonthPledge(202613, answer)).toThrow(RangeError);
    expect(() => decodeMonthPledge(202612.5, answer)).toThrow(RangeError);
    expect(decodeMonthPledge(202612, answer)).toEqual({ period: 202612, amount: 5n, open: true });
  });
});
