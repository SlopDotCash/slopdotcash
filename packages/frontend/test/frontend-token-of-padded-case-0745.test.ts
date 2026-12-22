// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { tokenOf, type FeeTerms } from "../src/wallets/fee/feeCalls.ts";

const token = "1".repeat(32);
const terms: FeeTerms = {
  networks: [],
  feeWallet: "0xfee",
  burn: "0xburn",
  solana: { network: "solana-mainnet", programId: "2".repeat(32), token, symbol: "USDC", decimals: 6, keptTo: "3".repeat(32), switchedOn: true },
};

describe("fee token recording spelling", () => {
  it("recognises the published Solana token recorded padded or with a capitalised network", () => {
    expect(tokenOf(terms, " Solana-Mainnet ", ` ${token} `)).toEqual({ kind: "stable", symbol: "USDC", decimals: 6 });
    expect(tokenOf(terms, "solana-mainnet", token)).toEqual({ kind: "stable", symbol: "USDC", decimals: 6 });
  });

  it("still reads a different token as no token", () => {
    expect(tokenOf(terms, "solana-mainnet", ` ${"2".repeat(32)} `)).toBeUndefined();
    expect(tokenOf(terms, "solana-devnet", token)).toBeUndefined();
  });
});
