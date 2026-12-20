import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prizeExplorer networks", () => {
  it("does not send an unknown network to the Robinhood explorer", () => {
    expect(prizeExplorer("ethereum-mainnet", "0xabc")).toBe("");
    expect(prizeExplorer("base-sepolia", "0xabc")).toBe("");
    expect(prizeExplorer("", "0xabc")).toBe("");
  });
  it("keeps the known prize networks", () => {
    expect(prizeExplorer("base-mainnet", "0xabc")).toBe("https://basescan.org/address/0xabc");
    expect(prizeExplorer("robinhood-mainnet", "0xabc")).toBe("https://robinhoodchain.blockscout.com/address/0xabc");
    expect(prizeExplorer("solana-mainnet", "abc")).toBe("https://explorer.solana.com/address/abc");
  });
});
