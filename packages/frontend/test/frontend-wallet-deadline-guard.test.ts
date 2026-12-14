// spec/frontend/projections.md, "Story: See my contributor allocation on Payouts"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

const wallet = { chain: "base", authorized: true, firstAuthorizedAtMs: 1_000 };

describe("walletRegisteredInTime", () => {
  it("does not treat an infinite deadline as registering in time", () => {
    expect(walletRegisteredInTime([wallet], "base", 2_000)).toBe(true);
    expect(walletRegisteredInTime([wallet], "base", 1_000)).toBe(false);
    expect(walletRegisteredInTime([wallet], "base", Number.POSITIVE_INFINITY)).toBe(false);
    expect(walletRegisteredInTime([wallet], "base", Number.NaN)).toBe(false);
    expect(walletRegisteredInTime([{ ...wallet, firstAuthorizedAtMs: Number.NaN }], "base", 2_000)).toBe(false);
    expect(walletRegisteredInTime([{ ...wallet, firstAuthorizedAtMs: Number.POSITIVE_INFINITY }], "base", 2_000)).toBe(false);
  });
});
