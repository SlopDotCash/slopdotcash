import { describe, expect, it } from "vitest";
import { toSolidityPascal } from "../../gen/solidity.ts";

describe("toSolidityPascal", () => {
  it("never emits a type name starting with a digit", () => {
    expect(toSolidityPascal("2fa")).toBe("_2fa");
    expect(toSolidityPascal("123")).toBe("_123");
    expect(toSolidityPascal("2-factor-auth")).toBe("_2FactorAuth");
  });
  it("keeps ordinary names unchanged", () => {
    expect(toSolidityPascal("orderBook")).toBe("OrderBook");
    expect(toSolidityPascal("ERC20")).toBe("ERC20");
    expect(toSolidityPascal("")).toBe("Contract");
  });
});
