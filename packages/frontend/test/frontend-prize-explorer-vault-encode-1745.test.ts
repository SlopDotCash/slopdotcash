// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";
describe("prize explorer vault encoding", () => {
  it("encodes the vault in the EVM explorer address", () => {
    expect(prizeExplorer("base-mainnet", "a b/c?d#e")).toBe("https://basescan.org/address/a%20b%2Fc%3Fd%23e");
    expect(prizeExplorer("robinhood-mainnet", "a b")).toBe("https://robinhoodchain.blockscout.com/address/a%20b");
  });
  it("still links an ordinary vault as before", () => {
    const vault = `0x${"ab".repeat(20)}`;
    expect(prizeExplorer("base-mainnet", vault)).toBe(`https://basescan.org/address/${vault}`);
    expect(prizeExplorer("solana-mainnet", "11111111111111111111111111111111")).toBe("https://explorer.solana.com/address/11111111111111111111111111111111");
  });
});
