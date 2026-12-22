// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { stillDueSolana, type ShownRecord, type SolanaFeeWay } from "../src/screens/fee/record.ts";

const way = (network: string, amount: string): SolanaFeeWay => ({
  network, programId: "program", token: "TokenMint1111111111111111111111111111111", symbol: "USDC", decimals: 6,
  amount, minimumAccepted: amount, keptTo: "keptTo1111111111111111111111111111111111", kind: "stable",
});
const fresh = (solana: SolanaFeeWay | null): ShownRecord => ({
  item: `0x${"a".repeat(64)}`, stableMinor: "2000000", due: [], solana,
  slopWithheld: false, paid: null, outcome: null, resolveTransaction: null,
});

describe("still due Solana recording spelling", () => {
  it("reads a padded fresh way the same as an ordinary one", () => {
    expect(stillDueSolana(fresh(way(" Solana-Mainnet ", " 2000000 ")), way("solana-mainnet", "2000000"))).toBe(stillDueSolana(fresh(way("solana-mainnet", "2000000")), way("solana-mainnet", "2000000")));
    expect(stillDueSolana(fresh(way("solana-mainnet", "2000000")), way("solana-mainnet", "2000000"))).toBe(true);
  });

  it("still reads a way whose amount has changed as no longer due", () => {
    expect(stillDueSolana(fresh(way(" Solana-Mainnet ", " 3000000 ")), way("solana-mainnet", "2000000"))).toBe(false);
  });
});
