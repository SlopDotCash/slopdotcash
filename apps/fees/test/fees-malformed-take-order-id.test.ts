import { describe, expect, it } from "vitest";
import { takeOrdersCalldata } from "../src/dln/evmCalldata.ts";
describe("malformed take order id",()=>{
  it("a malformed take order id builds no call",()=>{
    expect(takeOrdersCalldata("0x1234")).toBe("0x");
    expect(takeOrdersCalldata(`0x${"a".repeat(64)}`)).toHaveLength(74);
  });
});
