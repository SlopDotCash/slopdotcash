// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";
describe("wallet registered in time against an unusable deadline", () => {
  const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
  const wallet = { chain: "base", authorized: true, firstAuthorizedAtMs: closesAtMs - 1 };
  it("does not count a wallet against a non-finite deadline or authorization time", () => {
    expect(walletRegisteredInTime([wallet], "base", Number.POSITIVE_INFINITY)).toBe(false);
    expect(walletRegisteredInTime([wallet], "base", Number.NaN)).toBe(false);
    expect(walletRegisteredInTime([{ ...wallet, firstAuthorizedAtMs: Number.POSITIVE_INFINITY }], "base", Number.POSITIVE_INFINITY)).toBe(false);
  });
  it("still counts an authorization strictly before a finite deadline", () => {
    expect(walletRegisteredInTime([wallet], "base", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ ...wallet, firstAuthorizedAtMs: closesAtMs }], "base", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ ...wallet, chain: "solana" }], "base", closesAtMs)).toBe(false);
  });
});
