// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { nativeDailyLiability, nativeFeeEarnings } from "../src/kernels/nativeLiability.ts";

describe("native liability recording spelling", () => {
  it("names a padded native liability the same as an ordinary one", () => {
    expect(nativeDailyLiability(2, [
      { kind: " Actual ", settlement: { kind: " Dated ", day: " 2026-12-23 " }, amount: 7n },
      { kind: " Unsettled ", bucket: 0, maximum: 5n },
      { kind: "UNSETTLED", bucket: 1, maximum: 11n },
    ] as never, " 2026-12-23 ")).toBe(23n);
    expect(nativeFeeEarnings([
      { kind: " Direct ", recipient: " wallet-a ", amount: 9n, at: " 2026-12-23T01:00:00Z " },
      { kind: " Claim ", amount: 4n, at: "2026-12-23T02:00:00Z" },
      { kind: " Conversion ", amount: 3n },
    ] as never, " wallet-a ")).toEqual({
      amount: 10n,
      receipt: { kind: "first", at: "2026-12-23T01:00:00Z" },
      hasDirectCredit: true,
    });
  });

  it("still names an ordinary native liability as before", () => {
    expect(nativeDailyLiability(1, [
      { kind: "actual", settlement: { kind: "dated", day: "2026-12-23" }, amount: 7n },
      { kind: "unsettled", bucket: 0, maximum: 5n },
    ], "2026-12-23")).toBe(12n);
    expect(nativeFeeEarnings([
      { kind: "direct", recipient: "wallet-b", amount: 9n, at: "2026-12-23T01:00:00Z" },
    ], "wallet-a")).toEqual({ amount: 0n, receipt: { kind: "absent" }, hasDirectCredit: false });
  });
});
