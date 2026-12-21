// spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row"
import { describe, expect, it } from "vitest";
import { feeWays } from "../src/fee/comments.ts";

const option = (network: string) => ({
  network,
  chainId: null,
  contract: "0x0000000000000000000000000000000000000001",
  token: "0x0000000000000000000000000000000000000002",
  symbol: "USDC",
  decimals: 6,
  amount: "1000000",
  keptTo: "0x0000000000000000000000000000000000000003",
});

describe("fee way network naming", () => {
  it("keeps an unknown network named like a prototype member as its own name", () => {
    for (const network of ["constructor", "toString", "__proto__"]) {
      expect(feeWays([option(network)])[0]?.networkName).toBe(network);
    }
    expect(feeWays([option("base-mainnet")])[0]?.networkName).toBe("Base");
  });
});
