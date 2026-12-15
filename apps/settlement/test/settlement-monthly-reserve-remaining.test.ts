// spec/settlement/escrow.md, "On EVM a legacy V1 root commits every leaf at once and counts an identical existing award once"
import { describe, expect, it } from "vitest";
import { decodeMonthlyReserve } from "../src/chain/evm/monthlyRoot.ts";
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const answers = (total: bigint, remaining: bigint) => ({ root: `0x${"11".repeat(32)}`, reserve: `0x${"22".repeat(32)}${word(total)}${word(remaining)}${word(1n)}${word(7n)}` });
describe("monthly reserve remaining", () => {
  it("remaining past the total reads as no reserve", () => {
    expect(decodeMonthlyReserve(answers(5n, 6n))).toBeUndefined();
  });
  it("remaining within the total still reads", () => {
    expect(decodeMonthlyReserve(answers(5n, 5n))?.remaining).toBe(5n);
  });
});
