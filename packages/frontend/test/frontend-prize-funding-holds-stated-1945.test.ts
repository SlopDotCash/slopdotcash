// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import type { PrizePot } from "@repo/settlement/client";
import { describe, expect, it } from "vitest";
import { fundingText } from "../src/screens/prizes/text.ts";
const potWith = (chain: unknown): PrizePot =>
  ({
    status: "registered",
    network: "base-mainnet",
    token: "0x1234567890abcdef1234567890abcdef12345678",
    statedAmount: "1000000",
    chain,
  }) as unknown as PrizePot;
describe("prize funding text for a pot holding its stated amount", () => {
  it("shows no not-funded line once the pot holds at least its stated amount", () => {
    expect(fundingText(potWith({ funded: false, totalDeposited: "1000000" }))).toBeUndefined();
    expect(fundingText(potWith({ funded: false, totalDeposited: "2000000" }))).toBeUndefined();
  });
  it("still names the shortfall below the stated amount and an unread chain", () => {
    expect(fundingText(potWith({ funded: false, totalDeposited: "500000" }))).toBe("Not funded yet: 0.5 token 0x1234\u20265678 of 1 token 0x1234\u20265678");
    expect(fundingText(potWith(undefined))).toBe("Not funded yet");
    expect(fundingText(potWith({ funded: true, totalDeposited: "1000000" }))).toBeUndefined();
  });
});
