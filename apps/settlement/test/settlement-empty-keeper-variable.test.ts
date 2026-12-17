import { describe, expect, it } from "vitest";
import { processVariable } from "../src/keeper/environment.ts";
describe("empty keeper variable",()=>{
  it("an empty keeper variable reads as unset",()=>{
    const before = process.env.KEEPER_EVM_PRIVATE_KEY;
    try {
      process.env.KEEPER_EVM_PRIVATE_KEY = "   ";
      expect(processVariable("KEEPER_EVM_PRIVATE_KEY")).toBeUndefined();
      process.env.KEEPER_EVM_PRIVATE_KEY = "key";
      expect(processVariable("KEEPER_EVM_PRIVATE_KEY")).toBe("key");
    } finally {
      if (before === undefined) delete process.env.KEEPER_EVM_PRIVATE_KEY; else process.env.KEEPER_EVM_PRIVATE_KEY = before;
    }
  });
});
