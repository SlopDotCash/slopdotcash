// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { isSolanaFeeNetwork } from "../src/wallets/fee/feeCalls.ts";

describe("Solana fee network recording spelling", () => {
  it("reads a padded or differently-cased Solana network the same as an ordinary one", () => {
    expect(isSolanaFeeNetwork(" Solana-Mainnet ")).toBe(true);
    expect(isSolanaFeeNetwork("SOLANA-DEVNET")).toBe(true);
    expect(isSolanaFeeNetwork("solana-mainnet")).toBe(true);
  });

  it("still reads another or blank network as not Solana", () => {
    expect(isSolanaFeeNetwork("base-mainnet")).toBe(false);
    expect(isSolanaFeeNetwork("solana")).toBe(false);
    expect(isSolanaFeeNetwork("   ")).toBe(false);
  });
});
