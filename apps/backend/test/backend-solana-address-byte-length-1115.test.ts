// spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row"
import { describe, expect, it } from "vitest";
import { isSolanaAddressText } from "../src/wallets/verify.ts";

describe("isSolanaAddressText", () => {
  it("accepts addresses that decode to thirty-two bytes", () => {
    expect(isSolanaAddressText("11111111111111111111111111111111")).toBe(true);
    expect(isSolanaAddressText("So11111111111111111111111111111111111111112")).toBe(true);
    expect(isSolanaAddressText("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")).toBe(true);
  });

  it("refuses base58 text that decodes to some other length", () => {
    expect(isSolanaAddressText("1".repeat(44))).toBe(false);
    expect(isSolanaAddressText("1".repeat(33))).toBe(false);
    expect(isSolanaAddressText("z".repeat(44))).toBe(false);
    expect(isSolanaAddressText("2".repeat(32))).toBe(false);
  });

  it("still refuses short or non-base58 text", () => {
    expect(isSolanaAddressText("1111")).toBe(false);
    expect(isSolanaAddressText("0".repeat(32))).toBe(false);
    expect(isSolanaAddressText("O".repeat(32))).toBe(false);
    expect(isSolanaAddressText("")).toBe(false);
  });
});
