// spec/slopbot/submissionFeeGate.md, "One job asks under a lease, and a failed write hands the lease back"
import { describe, expect, it } from "vitest";
import { feeWays } from "../src/fee/comments.ts";

const option = (network: string) => ({
  network,
  chainId: null,
  contract: "0x0000000000000000000000000000000000000001",
  token: "0x0000000000000000000000000000000000000002",
  symbol: "USDC",
  decimals: 6,
  amount: "2000000",
  keptTo: "0x0000000000000000000000000000000000000003",
});

describe("fee ways", () => {
  it("names a network like an Object member as itself, not as the inherited member", () => {
    expect(feeWays([option("toString")])[0]?.networkName).toBe("toString");
    expect(feeWays([option("constructor")])[0]?.networkName).toBe("constructor");
    expect(feeWays([option("__proto__")])[0]?.networkName).toBe("__proto__");
    expect(feeWays([option("base-mainnet")])[0]?.networkName).toBe("Base");
  });
});
