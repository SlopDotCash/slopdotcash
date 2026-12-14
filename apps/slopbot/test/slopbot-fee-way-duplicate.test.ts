// spec/slopbot/submissionFeeGate.md, "One job asks under a lease, and a failed write hands the lease back"
import { describe, expect, it } from "vitest";
import { type FeeOptionTerms, feeWays } from "../src/fee/comments.ts";

const way: FeeOptionTerms = {
  network: "base-mainnet",
  chainId: 8453,
  contract: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  symbol: "USDC",
  decimals: 6,
  amount: "2000000",
  keptTo: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
};

describe("submission fee ways", () => {
  it("lists one payment way once when the same option is named twice", () => {
    expect(feeWays([way, way])).toHaveLength(1);
    expect(feeWays([way, { ...way, contract: way.contract.toUpperCase().replace("0X", "0x") }])).toHaveLength(1);
  });

  it("still lists distinct networks and amounts", () => {
    expect(feeWays([way, { ...way, network: "robinhood-mainnet", chainId: 4663 }])).toHaveLength(2);
    expect(feeWays([way, { ...way, amount: "3000000" }])).toHaveLength(2);
  });

  it("still lists options differing only in chain id, symbol, or decimals", () => {
    expect(feeWays([way, { ...way, chainId: 1 }])).toHaveLength(2);
    expect(feeWays([way, { ...way, chainId: null }])).toHaveLength(2);
    expect(feeWays([way, { ...way, symbol: "SLOP" }])).toHaveLength(2);
    expect(feeWays([way, { ...way, decimals: 18 }])).toHaveLength(2);
  });
});
