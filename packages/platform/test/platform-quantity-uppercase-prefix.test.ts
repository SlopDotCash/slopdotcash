import { describe, expect, it } from "vitest";
import { quantity } from "../src/chain/evmCodec.ts";
describe("quantity uppercase prefix",()=>{
  it("a quantity spelled with an uppercase prefix reads",()=>{
    expect(quantity("0X10")).toBe(16n);
    expect(quantity("0x10")).toBe(16n);
    expect(quantity("0x01")).toBeUndefined();
  });
});
