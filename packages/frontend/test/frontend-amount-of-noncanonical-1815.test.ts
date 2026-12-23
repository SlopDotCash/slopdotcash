// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { amountOf } from "../src/screens/prizes/text.ts";
const pot = { network: "unknown-network", token: "0x1234567890abcdef" } as never;
describe("amount of a non-canonical minor value", () => {
  it("reads as unknown instead of throwing or reinterpreting", () => {
    for (const minor of ["1.5", "soon", "", "0x10", " 12 ", "+12", "012", "1e6"]) {
      expect(amountOf(pot, minor)).toBe("an unknown amount");
    }
  });
  it("still reads an ordinary amount as before", () => {
    expect(amountOf(pot, "1500000")).toBe(amountOf(pot, 1_500_000n));
    expect(amountOf(pot, "0")).toBe(amountOf(pot, 0n));
  });
});
