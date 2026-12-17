// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { processVariable } from "../src/keeper/environment.ts";

describe("processVariable whitespace", () => {
  it("reads a keeper variable value padded with surrounding whitespace", () => {
    const prior = process.env.KEEPER_EVM_PRIVATE_KEY;
    try {
      process.env.KEEPER_EVM_PRIVATE_KEY = "  abc123\n";
      expect(processVariable("KEEPER_EVM_PRIVATE_KEY")).toBe("abc123");
      process.env.KEEPER_EVM_PRIVATE_KEY = "   ";
      expect(processVariable("KEEPER_EVM_PRIVATE_KEY")).toBeUndefined();
      delete process.env.KEEPER_EVM_PRIVATE_KEY;
      expect(processVariable("KEEPER_EVM_PRIVATE_KEY")).toBeUndefined();
    } finally {
      if (prior === undefined) delete process.env.KEEPER_EVM_PRIVATE_KEY;
      else process.env.KEEPER_EVM_PRIVATE_KEY = prior;
    }
  });
});
