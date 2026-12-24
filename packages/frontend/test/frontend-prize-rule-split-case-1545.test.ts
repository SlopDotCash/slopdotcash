import { describe, expect, it } from "vitest";
import { fundingText, ruleText, withdrawable } from "../src/screens/prizes/text.ts";

const pot = (fields: Record<string, unknown>) => fields as never;

describe("a prize rule recorded in another case", () => {
  it("still reads its rule and funding", () => {
    expect(ruleText(pot({ rule: "SPLIT" }))).toBe("Split by merged work");
    expect(ruleText(pot({ rule: " split " }))).toBe("Split by merged work");
    expect(ruleText(pot({ rule: "picks" }))).toBe("Sponsor picks winners");
    expect(fundingText(pot({ status: "Registered", chain: undefined }))).toBe("Not funded yet");
    expect(fundingText(pot({ status: "registered", chain: { funded: true } }))).toBeUndefined();
    expect(fundingText(pot({ status: "open", chain: undefined }))).toBeUndefined();
  });
  it("still reads a picks pot as withdrawable after its deadline", () => {
    const base = { chain: { freeBalance: "10" }, windowEnd: 0, payoutDeadline: 100 };
    expect(withdrawable(pot({ ...base, rule: "Picks" }), 100)).toBe(true);
    expect(withdrawable(pot({ ...base, rule: "split" }), 100)).toBe(false);
  });
});
