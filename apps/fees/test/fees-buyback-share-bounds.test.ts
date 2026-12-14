// spec/fees/buyback.md, "An EVM order first approves exactly its amount to the pinned bridge"
import { describe, expect, it } from "vitest";
import { boundedSend, entitlement, shareOf } from "../src/kernels/buybackShares.ts";

describe("buyback shares", () => {
  it("keeps shares and sends inside their amounts", () => {
    expect(shareOf(100n, 2500n)).toBe(25n);
    expect(shareOf(100n, 20000n)).toBe(100n);
    expect(shareOf(-100n, 5000n)).toBe(0n);
    expect(shareOf(100n, -5000n)).toBe(0n);
    expect(boundedSend(10n, 8n, 6n)).toBe(6n);
    expect(boundedSend(10n, 10n, -5n)).toBe(0n);
    expect(entitlement(0n, 100n, 20000n, 30n)).toBe(70n);
  });
});
