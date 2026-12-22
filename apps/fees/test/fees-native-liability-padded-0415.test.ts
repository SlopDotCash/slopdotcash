// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { nativeDailyLiability, nativeFeeEarnings } from "../src/kernels/nativeLiability.ts";

describe("native liability recording spelling", () => {
  it("names a padded native liability the same as an ordinary one", () => {
    expect(nativeDailyLiability(1, [
      { kind: " Actual ", settlement: { kind: " Dated ", day: " 2026-12-01 " }, amount: 5n },
      { kind: " Unsettled ", bucket: 0, maximum: 7n },
    ] as never, "2026-12-01")).toBe(12n);
    expect(nativeFeeEarnings([
      { kind: " Direct ", recipient: " wallet ", amount: 3n, at: "2026-12-01T00:00:00.000Z" },
      { kind: " Claim ", amount: 2n, at: "2026-12-02T00:00:00.000Z" },
      { kind: " Conversion ", amount: 1n },
    ] as never, "wallet")).toEqual({ amount: 4n, receipt: { kind: "first", at: "2026-12-01T00:00:00.000Z" }, hasDirectCredit: true });
  });

  it("still names an ordinary native liability as before", () => {
    expect(nativeDailyLiability(1, [
      { kind: "actual", settlement: { kind: "dated", day: "2026-12-01" }, amount: 5n },
      { kind: "unsettled", bucket: 0, maximum: 7n },
    ], "2026-12-01")).toBe(12n);
    expect(nativeFeeEarnings([{ kind: "direct", recipient: "other", amount: 3n, at: "2026-12-01T00:00:00.000Z" }], "wallet"))
      .toEqual({ amount: 0n, receipt: { kind: "absent" }, hasDirectCredit: false });
  });
});
