// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prize explorer links", () => {
  it("links a network recorded in another case or padded to its own explorer", () => {
    expect(prizeExplorer(" Solana-Mainnet ", " Abc ")).toBe("https://explorer.solana.com/address/Abc");
    expect(prizeExplorer("BASE-MAINNET", "0xabc")).toBe("https://basescan.org/address/0xabc");
    expect(prizeExplorer("robinhood-mainnet", "0xabc")).toBe("https://robinhoodchain.blockscout.com/address/0xabc");
  });
});
