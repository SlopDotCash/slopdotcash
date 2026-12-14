// spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement"
import { describe, expect, it } from "vitest";
import { expiryTraversalStep } from "../src/kernels/expiryCoverage.ts";

const block = (parentSlot: number) => ({ blockhash: "tip", previousBlockhash: "prev", parentSlot, signatures: [] });

describe("expiry traversal slots", () => {
  it("refuses a step whose slots are not whole slot numbers", () => {
    expect(expiryTraversalStep("tx", "anchor", Number.NaN, Number.NaN, "tip", block(9)).kind).toBe("refused");
    expect(expiryTraversalStep("tx", "anchor", 10, 11, "tip", block(Number.NaN)).kind).toBe("refused");
    expect(expiryTraversalStep("tx", "anchor", 10.5, 11.5, "tip", block(10.5)).kind).toBe("refused");
    expect(expiryTraversalStep("tx", "anchor", -1, 0, "tip", block(-1)).kind).toBe("refused");
    expect(expiryTraversalStep("tx", "anchor", 10, 11, "tip", block(10))).toEqual({ kind: "advance", nextSlot: 10, expectedHash: "prev" });
    expect(expiryTraversalStep("tx", "tip", 10, 10, "tip", block(9)).kind).toBe("complete");
  });
});
