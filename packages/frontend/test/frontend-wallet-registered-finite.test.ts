// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

const wallet = (firstAuthorizedAtMs: number) => [{ chain: "base", authorized: true, firstAuthorizedAtMs }];

describe("wallet registered in time", () => {
  it("refuses an impossible authorization or closing instant", () => {
    expect(walletRegisteredInTime(wallet(1000), "base", Number.POSITIVE_INFINITY)).toBe(false);
    expect(walletRegisteredInTime(wallet(Number.POSITIVE_INFINITY), "base", Number.POSITIVE_INFINITY)).toBe(false);
    expect(walletRegisteredInTime(wallet(Number.NaN), "base", 2000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "", authorized: true, firstAuthorizedAtMs: 1000 }], "", 2000)).toBe(false);
  });
  it("still accepts a timely wallet and refuses a late one", () => {
    expect(walletRegisteredInTime(wallet(1000), "base", 2000)).toBe(true);
    expect(walletRegisteredInTime(wallet(2000), "base", 2000)).toBe(false);
    expect(walletRegisteredInTime(wallet(1000), "solana", 2000)).toBe(false);
  });
});
