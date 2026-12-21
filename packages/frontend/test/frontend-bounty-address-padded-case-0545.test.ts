// spec/frontend/walletAttempt.md, "Recovery and settlement use the saved record of the signed-in account only"
import { describe, expect, it } from "vitest";
import { sameAddress } from "../src/wallets/bounty/records.ts";

describe("bounty address recording spelling", () => {
  it("reads a padded or differently-cased address the same as an ordinary one", () => {
    expect(sameAddress(" 0xAbC ", "0xabc")).toBe(true);
    expect(sameAddress("0xABC", " 0xabc ")).toBe(true);
    expect(sameAddress("0xabc", "0xabc")).toBe(true);
  });

  it("still reads different or blank addresses as not the same", () => {
    expect(sameAddress("0xabc", "0xabd")).toBe(false);
    expect(sameAddress("", "")).toBe(false);
    expect(sameAddress("   ", "")).toBe(false);
  });
});
