// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { fundingText, refusedText, ruleText, withdrawable } from "../src/screens/prizes/text.ts";

describe("prize rule recording spelling", () => {
  it("reads a padded prize rule the same as an ordinary one", () => {
    expect(ruleText({ rule: " Split " } as never)).toBe("Split by merged work");
    expect(refusedText(" Over_Balance ")).toBe(refusedText("over_balance"));
    expect(fundingText({ status: " Registered ", chain: undefined } as never)).toBe("Not funded yet");
    const pot = { rule: " Picks ", windowEnd: 100, payoutDeadline: 200, chain: { freeBalance: "10" } } as never;
    expect(withdrawable(pot, 200)).toBe(true);
  });

  it("still reads an ordinary prize rule as before", () => {
    expect(ruleText({ rule: "picks" } as never)).toBe("Sponsor picks winners");
    expect(fundingText({ status: "closed", chain: undefined } as never)).toBeUndefined();
    expect(refusedText("other_reason")).toContain("other reason");
  });
});
