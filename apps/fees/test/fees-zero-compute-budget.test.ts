import { describe, expect, it } from "vitest";
import { computeBudgetWithin } from "../src/dln/solanaArgs.ts";
describe("zero compute budget", () => {
  it("a zero compute-unit budget is not within the DLN limit", () => {
    const program = "ComputeBudget111111111111111111111111111111";
    expect(computeBudgetWithin([{ program, accounts: [], data: new Uint8Array([2, 0, 0, 0, 0]) }], program).kind).toBe("Refused");
    expect(computeBudgetWithin([{ program, accounts: [], data: new Uint8Array([2, 0x40, 0x0d, 0x03, 0x00]) }], program).kind).toBe("Within");
    expect(computeBudgetWithin([], program).kind).toBe("Within");
  });
});
