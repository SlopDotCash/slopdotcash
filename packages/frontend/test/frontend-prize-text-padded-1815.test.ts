// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { fundingText, prizeExplorer, refusedText, ruleText } from "../src/screens/prizes/text.ts";

describe("prize text recording spelling", () => {
  it("shows a padded prize pot the same as an ordinary one", () => {
    expect(refusedText(" Over_Balance ")).toBe(refusedText("over_balance"));
    expect(refusedText("over_balance")).toContain("more than the prize's free balance");
    expect(refusedText(" Some_Reason ")).toContain("Some Reason");
    expect(ruleText({ rule: " Split " } as never)).toBe("Split by merged work");
    expect(ruleText({ rule: " Picks " } as never)).toBe("Sponsor picks winners");
    expect(fundingText({ status: " Registered ", chain: undefined } as never)).toBe("Not funded yet");
    expect(fundingText({ status: " Registered ", chain: { funded: true } } as never)).toBeUndefined();
    expect(fundingText({ status: " Draft ", chain: undefined } as never)).toBeUndefined();
  });

  it("links a padded prize network and vault the same as an ordinary one", () => {
    expect(prizeExplorer(" Solana-Mainnet ", " Vault111 ")).toBe(prizeExplorer("solana-mainnet", "Vault111"));
    expect(prizeExplorer("solana-mainnet", "Vault111")).toBe("https://explorer.solana.com/address/Vault111");
    expect(prizeExplorer(" Base-Mainnet ", " 0xabc ")).toBe(prizeExplorer("base-mainnet", "0xabc"));
    expect(prizeExplorer("base-mainnet", "0xabc")).toContain("/address/0xabc");
    expect(prizeExplorer(" Robinhood-Mainnet ", " 0xabc ")).toBe(prizeExplorer("robinhood-mainnet", "0xabc"));
  });
});
