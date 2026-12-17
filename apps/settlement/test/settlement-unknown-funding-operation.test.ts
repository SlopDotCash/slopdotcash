import { describe, expect, it } from "vitest";
import { fundingInstructions } from "../src/owner/ownerInstructions.ts";
describe("unknown funding operation", () => {
  it("an unknown operation builds no funding instruction", () => {
    const address = "11111111111111111111111111111111";
    const terms = { program: address, project: address, owner: address, asset: { kind: "Native" }, wallet: address, gross: 1n };
    expect(fundingInstructions({ ...terms, operation: "mystery" } as never)).toEqual([]);
    expect(fundingInstructions({ ...terms, operation: "deposit" } as never)).toHaveLength(1);
  });
});
