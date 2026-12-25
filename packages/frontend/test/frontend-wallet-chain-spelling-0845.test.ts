// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("wallet registered in time chain spelling", () => {
  it("reads the wallet chain however it is cased or padded", () => {
    expect(walletRegisteredInTime(
      [{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 100 }],
      "base",
      200,
    )).toBe(true);
    expect(walletRegisteredInTime(
      [{ chain: "base", authorized: true, firstAuthorizedAtMs: 100 }],
      "BASE",
      200,
    )).toBe(true);
  });

  it("keeps other chains, unauthorized and late confirmations as they were", () => {
    expect(walletRegisteredInTime(
      [{ chain: "solana", authorized: true, firstAuthorizedAtMs: 100 }], "base", 200,
    )).toBe(false);
    expect(walletRegisteredInTime(
      [{ chain: "base", authorized: false, firstAuthorizedAtMs: 100 }], "base", 200,
    )).toBe(false);
    expect(walletRegisteredInTime(
      [{ chain: "base", authorized: true, firstAuthorizedAtMs: 200 }], "base", 200,
    )).toBe(false);
  });
});
