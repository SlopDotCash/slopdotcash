// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";
describe("prize explorer unknown network", () => {
  it("links no explorer for a network a prize cannot be on", () => {
    const vault = `0x${"ab".repeat(20)}`;
    for (const network of ["ethereum", "base-sepolia", "robinhood-testnet", "solana-devnet", "", "some-new-chain"]) {
      expect(prizeExplorer(network, vault)).toBeUndefined();
    }
  });
  it("still links the three prize networks as before", () => {
    const vault = `0x${"ab".repeat(20)}`;
    expect(prizeExplorer("base-mainnet", vault)).toBe(`https://basescan.org/address/${vault}`);
    expect(prizeExplorer("robinhood-mainnet", vault)).toBe(`https://robinhoodchain.blockscout.com/address/${vault}`);
    expect(prizeExplorer("solana-mainnet", "11111111111111111111111111111111")).toBe("https://explorer.solana.com/address/11111111111111111111111111111111");
  });
});
