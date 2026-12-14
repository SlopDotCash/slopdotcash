// spec/frontend/walletAttempt.md, "Recovery and settlement use the saved record of the signed-in account only"
import { describe, expect, it } from "vitest";
import { sameAddress } from "../src/wallets/bounty/records.ts";

describe("saved wallet address", () => {
  it("calls no two texts the same wallet address unless both name one", () => {
    expect(sameAddress("", "")).toBe(false);
    expect(sameAddress("payer", "PAYER")).toBe(false);
    expect(sameAddress("0x123", "0x123")).toBe(false);
    expect(sameAddress("0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBe(true);
  });
});
