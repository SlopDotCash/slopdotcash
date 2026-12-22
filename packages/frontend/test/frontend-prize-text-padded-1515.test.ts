// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { fundingText, prizeExplorer, refusedText, ruleText, withdrawable } from "../src/screens/prizes/text.ts";

const pot = (pad: (value: string) => string) => ({
  rule: pad("picks"), status: pad("registered"), windowEnd: 100, payoutDeadline: 200,
  chain: { funded: false, freeBalance: "10", totalDeposited: "0", split: undefined, objectionUsed: false },
  network: pad("base-mainnet"), token: pad("0xtoken"), statedAmount: "100",
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("prize text recording spelling", () => {
  it("names a padded refusal and rule the same as ordinary ones", () => {
    expect(refusedText(" Over_Balance ")).toBe(refusedText("over_balance"));
    expect(refusedText("over_balance")).toContain("more than the prize's free balance");
    expect(refusedText(" Weird_Code ")).toContain("Weird Code");
    expect(ruleText({ rule: " Split " } as never)).toBe("Split by merged work");
    expect(ruleText({ rule: "picks" } as never)).toBe("Sponsor picks winners");
  });

  it("reads funding, withdrawal and explorer by the recorded kind", () => {
    expect(fundingText({ status: " Registered ", chain: undefined } as never)).toBe("Not funded yet");
    expect(withdrawable(pot(padded), 300)).toBe(withdrawable(pot(plain), 300));
    expect(withdrawable(pot(plain), 300)).toBe(true);
    expect(prizeExplorer(" Solana-Mainnet ", " vault ")).toBe("https://explorer.solana.com/address/vault");
    expect(prizeExplorer(" Base-Mainnet ", " 0xvault ")).toBe(prizeExplorer("base-mainnet", "0xvault"));
  });
});
