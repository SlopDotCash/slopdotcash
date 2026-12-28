// spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row"
import { expect, it } from "vitest";
import { isSolanaAddressText } from "../src/wallets/verify.ts";

it('a Solana address text decodes to thirty-two bytes, not merely base58 characters (spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row")', () => {
  // The system program (32 zero bytes) and the token program are addresses.
  expect(isSolanaAddressText("11111111111111111111111111111111")).toBe(true);
  expect(isSolanaAddressText("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")).toBe(true);
  expect(isSolanaAddressText(`${"1".repeat(31)}2`)).toBe(true);
  // Base58 text in the accepted length range can decode to another size:
  // 44 leading ones are 44 zero bytes, 33 ones are 33, and 32 small digits
  // carry only about 24 bytes of value.
  expect(isSolanaAddressText("1".repeat(44))).toBe(false);
  expect(isSolanaAddressText("1".repeat(33))).toBe(false);
  expect(isSolanaAddressText("z".repeat(44))).toBe(false);
  expect(isSolanaAddressText("2".repeat(32))).toBe(false);
  // Shape refusals are unchanged.
  expect(isSolanaAddressText("0".repeat(32))).toBe(false);
  expect(isSolanaAddressText("1".repeat(31))).toBe(false);
});
