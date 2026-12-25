// spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row"
import { describe, expect, it } from "vitest";
import { isCanonicalSignatureText, isSolanaAddressText } from "../src/wallets/verify.ts";

describe("wallet text spelling reading", () => {
  it("reads a padded solana address or signature as itself", () => {
    const address = "1".repeat(32);
    expect(isSolanaAddressText(address)).toBe(true);
    expect(isSolanaAddressText(` ${address} `)).toBe(true);
    expect(isSolanaAddressText("1".repeat(31))).toBe(false);
    expect(isSolanaAddressText(`0${"1".repeat(31)}`)).toBe(false);
    const signature = `${"A".repeat(86)}==`;
    expect(isCanonicalSignatureText(signature)).toBe(true);
    expect(isCanonicalSignatureText(` ${signature} `)).toBe(true);
    expect(isCanonicalSignatureText(`${"A".repeat(86)}=`)).toBe(false);
    expect(isCanonicalSignatureText(`${"A".repeat(85)}B==`)).toBe(false);
  });
});
