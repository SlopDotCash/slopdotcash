import { describe, expect, it } from "vitest";
import { sendFees } from "../src/kernels/attesterLimits.ts";
describe("send fees negative base", () => {
  it("send fees refuse a negative base fee", () => {
    expect(sendFees(-1000000n)).toEqual({ ok: false, maxFeePerGas: 0n, maxPriorityFeePerGas: 0n });
    expect(sendFees(0n)).toEqual({ ok: true, maxFeePerGas: 1000000n, maxPriorityFeePerGas: 1000000n });
  });
});
