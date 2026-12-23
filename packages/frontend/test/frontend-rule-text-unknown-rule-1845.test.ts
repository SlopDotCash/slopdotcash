// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { ruleText } from "../src/screens/prizes/text.ts";
const potOf = (rule: string) => ({ rule }) as never;
describe("rule text unknown rule", () => {
  it("reads as unknown for a rule a prize cannot have", () => {
    for (const rule of ["lottery", "", "random", "auction"]) {
      expect(ruleText(potOf(rule))).toBe("How winners are chosen is unknown");
    }
  });
  it("still reads the two prize rules as before", () => {
    expect(ruleText(potOf("split"))).toBe("Split by merged work");
    expect(ruleText(potOf("picks"))).toBe("Sponsor picks winners");
  });
});
