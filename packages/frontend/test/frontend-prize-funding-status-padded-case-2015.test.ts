// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import type { PrizePot } from "@repo/settlement/client";
import { describe, expect, it } from "vitest";
import { fundingText } from "../src/screens/prizes/text.ts";
const potWith = (status: string, chain: unknown): PrizePot =>
  ({
    status,
    network: "base-mainnet",
    token: "0x1234567890abcdef1234567890abcdef12345678",
    statedAmount: "1000000",
    chain,
  }) as unknown as PrizePot;
describe("prize funding text for a status recorded padded or in capitals", () => {
  it("still shows the funding line for a padded or capitalised registered pot", () => {
    expect(fundingText(potWith(" Registered ", undefined))).toBe("Not funded yet");
    expect(fundingText(potWith("REGISTERED", { funded: false, totalDeposited: "500000" }))).toBe("Not funded yet: 0.5 token 0x1234\u20265678 of 1 token 0x1234\u20265678");
  });
  it("still shows the line for a canonical registered pot and none otherwise", () => {
    expect(fundingText(potWith("registered", undefined))).toBe("Not funded yet");
    expect(fundingText(potWith("closed", undefined))).toBeUndefined();
    expect(fundingText(potWith("registered", { funded: true, totalDeposited: "1000000" }))).toBeUndefined();
  });
});
