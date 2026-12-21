// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prize explorer link", () => {
  it("has no explorer link for a network it does not know", () => {
    const vault = `0x${"ab".repeat(20)}`;
    expect(prizeExplorer("ethereum", vault)).toBeUndefined();
    expect(prizeExplorer("base-sepolia", vault)).toBeUndefined();
    expect(prizeExplorer("", vault)).toBeUndefined();
  });

  it("keeps the known network explorers", () => {
    const vault = `0x${"ab".repeat(20)}`;
    expect(prizeExplorer("base-mainnet", vault)).toBe(`https://basescan.org/address/${vault}`);
    expect(prizeExplorer("robinhood-mainnet", vault)).toBe(`https://robinhoodchain.blockscout.com/address/${vault}`);
    expect(prizeExplorer("solana-mainnet", "11111111111111111111111111111111")).toBe("https://explorer.solana.com/address/11111111111111111111111111111111");
  });
});
