import { describe, expect, it } from "vitest";
import { depositsCalldata, resolveCalldata } from "../src/submissionFee/abi.ts";

describe("deposit calldata", () => {
  it('encodes no call for an unmeasurable deposit id instead of throwing (spec/fees/submissionFeeSends.md, "The resolver signs only resolveMany for due deposits on the published contract, inside its native ceilings")', () => {
    expect(depositsCalldata(Number.NaN)).toBe("0x");
    expect(depositsCalldata(1.5)).toBe("0x");
    expect(depositsCalldata(-1)).toBe("0x");
    expect(depositsCalldata(0)).toBe("0x");
    expect(depositsCalldata(1)).toMatch(/^0xb02c43d0[0-9a-f]{64}$/u);
    expect(resolveCalldata([{ id: Number.NaN, refund: true }])).toBe("0x");
    expect(resolveCalldata([{ id: 1, refund: true }, { id: -2, refund: false }])).toBe("0x");
    expect(resolveCalldata([{ id: 0, refund: true }])).toBe("0x");
    expect(resolveCalldata([{ id: 1, refund: true }, { id: 0, refund: false }])).toBe("0x");
    expect(resolveCalldata([{ id: 1, refund: true }])).not.toBe("0x");
  });
});
