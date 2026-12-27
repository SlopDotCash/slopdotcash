// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { type ShownRecord, stillDueSolana } from "../src/screens/fee/record.ts";
import type { SolanaFeeWay } from "../src/wallets/fee/feeCalls.ts";

const way: SolanaFeeWay = {
  network: "solana",
  programId: "ProgramA1111111111111111111111111111111111",
  token: "TokenA111111111111111111111111111111111111",
  symbol: "USDC",
  decimals: 6,
  amount: "2000000",
  minimumAccepted: "2000000",
  keptTo: "KeepA1111111111111111111111111111111111111",
  kind: "stable",
};

const fresh = (solana: SolanaFeeWay | null): ShownRecord => ({
  item: "item",
  stableMinor: "2000000",
  due: [],
  solana,
  slopWithheld: false,
  shared: false,
  namesProject: false,
  blocked: false,
  onHold: false,
  paid: null,
  outcome: null,
  resolveTransaction: null,
});

describe("a Solana fee way is still due only on the terms reviewed", () => {
  it("stays due when the fresh record repeats the reviewed way", () => {
    expect(stillDueSolana(fresh(way), way)).toBe(true);
  });

  it("is no longer due when the fresh record keeps the fee to another address", () => {
    expect(stillDueSolana(fresh({ ...way, keptTo: "KeepB1111111111111111111111111111111111111" }), way)).toBe(false);
  });

  it("is no longer due when the fresh record names another program", () => {
    expect(stillDueSolana(fresh({ ...way, programId: "ProgramB1111111111111111111111111111111111" }), way)).toBe(false);
  });
});
