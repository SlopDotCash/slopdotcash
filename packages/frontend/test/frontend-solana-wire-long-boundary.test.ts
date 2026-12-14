// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"
import { describe, expect, it } from "vitest";
import { matchesAt, sameBetween, zeroBetween } from "../src/wallets/core/solanaWire.ts";

describe("Solana wire byte comparisons", () => {
  it("compares a long byte range without recursing over every byte", () => {
    const bytes = new Uint8Array(200_000);
    expect(sameBetween(bytes, bytes, 0, bytes.length)).toBe(true);
    expect(zeroBetween(bytes, 0, bytes.length)).toBe(true);
    expect(matchesAt(bytes, 0, bytes, 0)).toBe(true);
    bytes[199_999] = 1;
    expect(zeroBetween(bytes, 0, bytes.length)).toBe(false);
    expect(sameBetween(bytes, new Uint8Array(200_000), 0, bytes.length)).toBe(false);
  });
});
