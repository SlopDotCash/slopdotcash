import { describe, expect, it } from "vitest";
import { fundingText, prizeExplorer, ruleText, withdrawable } from "../src/screens/prizes/text.ts";

const pot = (rule: string) =>
  ({
    rule,
    status: "registered",
    chain: { freeBalance: "10", split: undefined },
    windowEnd: 1000,
    payoutDeadline: 2000,
  }) as never;

describe("a prize pot recorded in another spelling", () => {
  it("still names its rule and funding", () => {
    expect(ruleText({ rule: "Split" } as never)).toBe("Split by merged work");
    expect(ruleText({ rule: "split" } as never)).toBe("Split by merged work");
    expect(ruleText({ rule: "Picks" } as never)).toBe("Sponsor picks winners");
    expect(fundingText({ status: "Registered", chain: undefined } as never)).toBe("Not funded yet");
    expect(fundingText({ status: "registered", chain: undefined } as never)).toBe("Not funded yet");
  });
  it("still links its vault to its own explorer", () => {
    expect(prizeExplorer("solana_mainnet", "Vault123")).toBe("https://explorer.solana.com/address/Vault123");
    expect(prizeExplorer("Solana Mainnet", "Vault123")).toBe(prizeExplorer("solana-mainnet", "Vault123"));
    expect(prizeExplorer("base_mainnet", "0xabc")).toBe(prizeExplorer("base-mainnet", "0xabc"));
  });
  it("still reads a Picks pot as withdrawable after its deadline", () => {
    expect(withdrawable(pot("Picks"), 2000)).toBe(true);
    expect(withdrawable(pot("picks"), 2000)).toBe(true);
    expect(withdrawable(pot("Split"), 2000)).toBe(false);
  });
});
