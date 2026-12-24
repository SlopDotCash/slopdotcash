import { describe, expect, it } from "vitest";
import { prizeExplorer, refusedText } from "../src/screens/prizes/text.ts";

describe("a prize vault recorded with underscores", () => {
  it("still links the explorer for its network", () => {
    expect(prizeExplorer("solana_mainnet", "Vault1")).toBe("https://explorer.solana.com/address/Vault1");
    expect(prizeExplorer("Solana Mainnet", "Vault1")).toBe("https://explorer.solana.com/address/Vault1");
    expect(prizeExplorer("base_mainnet", "0xabc")).toBe(prizeExplorer("base-mainnet", "0xabc"));
    expect(prizeExplorer("base_mainnet", "0xabc")).not.toBe(prizeExplorer("robinhood_mainnet", "0xabc"));
    expect(prizeExplorer("robinhood_mainnet", "0xabc")).toBe(prizeExplorer("robinhood-mainnet", "0xabc"));
  });
  it("still reads a hyphen-spelled picks refusal", () => {
    expect(refusedText("over-balance")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
    expect(refusedText("Over Balance")).toBe(refusedText("over_balance"));
    expect(refusedText("some_new_refusal")).toBe("Slop refused these picks: some new refusal. Check them and submit again.");
  });
});
