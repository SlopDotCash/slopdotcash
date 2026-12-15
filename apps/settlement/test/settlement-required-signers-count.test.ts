// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"; spec/settlement/solanaScan.md, "A fresh scan invocation verifies the selected endpoint's network"
import { describe, expect, it } from "vitest";
import { requiredSigners } from "../src/chain/solana/transactions.ts";
const message = (requiredSignatures: number) => ({ accountKeys: ["a", "b", "c"], header: { requiredSignatures } }) as never;
describe("required signers count", () => {
  it("a count naming no whole signers requires nobody", () => {
    expect(requiredSigners(message(-1))).toEqual([]);
    expect(requiredSigners(message(1.5))).toEqual([]);
    expect(requiredSigners(message(Number.NaN))).toEqual([]);
  });
  it("a whole count still names its signers", () => {
    expect(requiredSigners(message(2))).toEqual(["a", "b"]);
    expect(requiredSigners(message(0))).toEqual([]);
  });
});
