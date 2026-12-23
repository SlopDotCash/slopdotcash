// spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
import { describe, expect, it } from "vitest";
import { withdrawable } from "../src/screens/prizes/text.ts";
const potOf = (freeBalance: string) =>
  ({ rule: "picks", windowEnd: 100, payoutDeadline: 200, chain: { freeBalance } }) as never;
describe("withdrawable non-canonical free balance", () => {
  it("never reads as withdrawable instead of throwing or reinterpreting", () => {
    for (const freeBalance of ["1.5", "soon", "", "0x10", " 12 ", "+12", "012", "1e6", "-5"]) {
      expect(withdrawable(potOf(freeBalance), 300)).toBe(false);
    }
  });
  it("still reads an ordinary balance as before", () => {
    expect(withdrawable(potOf("12"), 300)).toBe(true);
    expect(withdrawable(potOf("0"), 300)).toBe(false);
    expect(withdrawable(potOf("12"), 150)).toBe(false);
  });
});
