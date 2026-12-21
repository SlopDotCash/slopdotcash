// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { fundingText, prizeExplorer, ruleText, withdrawable } from "../src/screens/prizes/text.ts";

const pot = (pad: boolean) =>
  ({
    rule: pad ? " Picks " : "picks",
    status: pad ? " Registered " : "registered",
    chain: { freeBalance: "10", split: undefined },
    windowEnd: 1_000,
    payoutDeadline: 2_000,
  }) as never;

describe("prize pot recording spelling", () => {
  it("reads a padded pot the same as an ordinary one", () => {
    expect(ruleText({ rule: " Split " } as never)).toBe("Split by merged work");
    expect(ruleText({ rule: "picks" } as never)).toBe("Sponsor picks winners");
    expect(fundingText({ status: " REGISTERED ", chain: undefined } as never)).toBe("Not funded yet");
    expect(withdrawable(pot(true), 2_000)).toBe(withdrawable(pot(false), 2_000));
    expect(withdrawable(pot(false), 2_000)).toBe(true);
  });

  it("links a padded network to its own explorer and still hides an unregistered pot", () => {
    expect(prizeExplorer(" Solana-Mainnet ", "vault")).toBe("https://explorer.solana.com/address/vault");
    expect(prizeExplorer("base-mainnet", "vault")).toContain("/address/vault");
    expect(fundingText({ status: "draft", chain: undefined } as never)).toBeUndefined();
  });
});
