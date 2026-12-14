import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prizeExplorer", () => {
  it("links only the three prize networks, never Robinhood for another network", () => {
    const vault = `0x${"ab".repeat(20)}`;
    expect(prizeExplorer("base-mainnet", vault)).toBe(`https://basescan.org/address/${vault}`);
    expect(prizeExplorer("robinhood-mainnet", vault)).toBe(`https://robinhoodchain.blockscout.com/address/${vault}`);
    for (const network of ["ethereum", "ethereum-sepolia", "base-sepolia", "robinhood-testnet", "solana-devnet", "unknown"]) {
      expect(prizeExplorer(network, vault)).toBeUndefined();
    }
  });
});
