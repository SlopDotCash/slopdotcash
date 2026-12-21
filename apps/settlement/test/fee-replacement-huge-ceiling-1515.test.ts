// spec/settlement/feeReplacement.md, "Each step raises both fee fields by at least 10% and at most 25%, within three times the original and the absolute ceiling"
import { assert, describe, it } from "@effect/vitest";
import { nextReplacement } from "../src/kernels/feeReplacement.ts";

const fees = { maxFeePerGas: 100n, maxPriorityFeePerGas: 100n };

describe("nextReplacement ceiling", () => {
  it('still replaces under a ceiling far above the safe-integer fee bound (spec/settlement/feeReplacement.md, "Each step raises both fee fields by at least 10% and at most 25%, within three times the original and the absolute ceiling")', () => {
    assert.deepStrictEqual(nextReplacement({ original: fees, latest: fees, ceiling: 10n ** 18n }), {
      kind: "Replace",
      fees: { maxFeePerGas: 125n, maxPriorityFeePerGas: 125n },
    });
  });

  it("still replaces under an ordinary ceiling and keeps waiting under a ceiling below the step", () => {
    assert.deepStrictEqual(nextReplacement({ original: fees, latest: fees, ceiling: 1000n }), {
      kind: "Replace",
      fees: { maxFeePerGas: 125n, maxPriorityFeePerGas: 125n },
    });
    assert.deepStrictEqual(nextReplacement({ original: fees, latest: fees, ceiling: 109n }), { kind: "Keep" });
  });
});
