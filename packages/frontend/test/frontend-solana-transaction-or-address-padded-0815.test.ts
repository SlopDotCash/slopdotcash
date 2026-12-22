// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { isSolanaTransactionOrAddress } from "../src/wallets/fee/feeCalls.ts";

const address = "1".repeat(32);
const signature = "1".repeat(64);

describe("Solana transaction or address recording spelling", () => {
  it("recognises a padded address or signature the same as an ordinary one", () => {
    expect(isSolanaTransactionOrAddress(` ${address} `)).toBe(true);
    expect(isSolanaTransactionOrAddress(` ${signature} `)).toBe(true);
    expect(isSolanaTransactionOrAddress(address)).toBe(true);
    expect(isSolanaTransactionOrAddress(signature)).toBe(true);
  });

  it("still reads a value that is neither as neither", () => {
    expect(isSolanaTransactionOrAddress(" not-a-transaction ")).toBe(false);
    expect(isSolanaTransactionOrAddress("   ")).toBe(false);
  });
});
