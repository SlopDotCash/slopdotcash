// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { nativeDailyLiability } from "../src/kernels/nativeLiability.ts";

describe("nativeDailyLiability", () => {
  it("counts settled and pending liability", () => {
    expect(nativeDailyLiability(3, [
      { kind: "actual", settlement: { kind: "dated", day: "2026-12-14" }, amount: 3n },
      { kind: "unsettled", bucket: 2, maximum: 5n },
    ], "2026-12-14")).toBe(8n);
  });

  it("does not drop pending liability for a non-finite or short bucket count", () => {
    expect(nativeDailyLiability(Number.NaN, [
      { kind: "actual", settlement: { kind: "dated", day: "2026-12-14" }, amount: 3n },
      { kind: "unsettled", bucket: 2, maximum: 5n },
    ], "2026-12-14")).toBe(8n);
    expect(nativeDailyLiability(1, [{ kind: "unsettled", bucket: 2, maximum: 5n }], "2026-12-14")).toBe(5n);
    expect(nativeDailyLiability(Number.POSITIVE_INFINITY, [{ kind: "unsettled", bucket: 0, maximum: 5n }], "2026-12-14")).toBe(5n);
  });
});
