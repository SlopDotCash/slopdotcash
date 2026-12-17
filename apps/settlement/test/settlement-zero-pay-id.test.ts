import { describe, expect, it } from "vitest";
import { payCalldata } from "../src/chain/evm/actions.ts";
describe("zero pay id",()=>{
  it("paying a zero award id builds no calldata",()=>{
    expect(()=>payCalldata(`0x${"0".repeat(64)}` as never, 1n)).toThrow(RangeError);
    expect(payCalldata(`0x${"1".repeat(64)}` as never, 1n)).toMatch(/^0x[0-9a-f]+$/u);
  });
});
