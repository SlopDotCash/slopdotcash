// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("wallet registered in time", () => {
  it("matches a padded chain and never a blank one", () => {
    const wallets = [{ chain: " base ", authorized: true, firstAuthorizedAtMs: 1_000 }];
    expect(walletRegisteredInTime(wallets, "base", 2_000)).toBe(true);
    expect(walletRegisteredInTime([{ chain: " ", authorized: true, firstAuthorizedAtMs: 1_000 }], " ", 2_000)).toBe(false);
  });

  it("does not count a fractional or unreadable confirmation time", () => {
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 1_000.5 }], "base", 2_000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 1_000 }], "base", Number.NaN)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 2_000 }], "base", 2_000)).toBe(false);
  });
});
