// spec/settlement/signer.md, "Cancellation of an obsolete intent uses the same nonce and an empty zero-value self-transfer"
import { describe, expect, it } from "vitest";
import { gasEnvelope, gasWithMargin, sendFees } from "../src/kernels/attesterLimits.ts";

describe("attester fee limits", () => {
  it("prices a send from a valid base fee", () => {
    expect(sendFees(1000000n)).toEqual({ ok: true, maxFeePerGas: 3000000n, maxPriorityFeePerGas: 1000000n });
    expect(gasWithMargin(100n)).toBe(120n);
  });

  it("refuses a negative fee instead of pricing it", () => {
    expect(sendFees(-1000000n)).toEqual({ ok: false, maxFeePerGas: 0n, maxPriorityFeePerGas: 0n });
    expect(sendFees(-500000n).ok).toBe(false);
    expect(gasEnvelope(-21000n)).toBe(0n);
    expect(gasWithMargin(-100n)).toBe(0n);
  });
});
