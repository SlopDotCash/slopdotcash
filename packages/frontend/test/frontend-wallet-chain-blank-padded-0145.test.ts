// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

const closesAtMs = Date.parse("2026-12-01T00:00:00Z");

describe("wallet chain recorded blank, padded or in another case", () => {
  it("counts a timely confirmation on its own chain", () => {
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: true, firstAuthorizedAtMs: closesAtMs - 1 }], "base", closesAtMs)).toBe(true);
  });

  it("never counts a blank chain or an unusable time", () => {
    expect(walletRegisteredInTime([{ chain: "  ", authorized: true, firstAuthorizedAtMs: closesAtMs - 1 }], "", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: Number.POSITIVE_INFINITY }], "base", Number.POSITIVE_INFINITY)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "solana", authorized: true, firstAuthorizedAtMs: closesAtMs - 1 }], "base", closesAtMs)).toBe(false);
  });
});
