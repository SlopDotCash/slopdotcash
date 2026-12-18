import { describe, expect, it } from "vitest";
import { pledgeMonthsCalldata } from "../src/chain/evm/actions.ts";
describe("pledge months overflow", () => {
  it("a pledge running past the last period is refused", () => {
    expect(() => pledgeMonthsCalldata(999912, 2, 1n)).toThrow(RangeError);
    expect(pledgeMonthsCalldata(999911, 2, 1n)).toMatch(/^0x[0-9a-f]+$/u);
    expect(pledgeMonthsCalldata(202612, 2, 1n)).toMatch(/^0x[0-9a-f]+$/u);
  });
});
