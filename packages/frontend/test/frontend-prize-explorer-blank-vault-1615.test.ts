// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";
describe("prize vault explorer link", () => {
  it("links a blank vault to the explorer itself", () => {
    expect(prizeExplorer("base-mainnet", "   ")).toBe("https://basescan.org/");
    expect(prizeExplorer("solana-mainnet", "")).toBe("https://explorer.solana.com/");
    expect(prizeExplorer("base-mainnet", " 0xabc ")).toBe("https://basescan.org/address/0xabc");
    expect(prizeExplorer("solana-mainnet", " vault ")).toBe("https://explorer.solana.com/address/vault");
  });
  it("still links an ordinary vault to its address as before", () => {
    expect(prizeExplorer("base-mainnet", "0xabc")).toBe("https://basescan.org/address/0xabc");
    expect(prizeExplorer("solana-mainnet", "vault")).toBe("https://explorer.solana.com/address/vault");
  });
});
