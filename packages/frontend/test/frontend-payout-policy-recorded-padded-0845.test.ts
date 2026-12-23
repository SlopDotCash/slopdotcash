// spec/settlement/money.md, "Each fee rate is named once"
import { describe, expect, it } from "vitest";
import { payoutFee, payoutFeeForRecorded } from "../src/kernels/payout.ts";

describe("payout policy recording spelling", () => {
  it("names a padded payout policy the same as an ordinary one", () => {
    expect(payoutFeeForRecorded({ gross: 400n, policy: " Security_Bounty " })).toBe(100n);
    expect(payoutFeeForRecorded({ gross: 1_000_000n, policy: " ORDINARY " })).toBe(20_000n);
    expect(payoutFeeForRecorded({ gross: 400n, policy: "security bounty" })).toBe(payoutFee({ gross: 400n, policy: "security-bounty" }));
  });

  it("still names an ordinary payout policy as before", () => {
    expect(payoutFeeForRecorded({ gross: 400n, policy: "security-bounty" })).toBe(100n);
    expect(payoutFeeForRecorded({ gross: 400n, policy: "mystery" })).toBeUndefined();
    expect(payoutFeeForRecorded({ gross: 400n, policy: "" })).toBeUndefined();
  });
});
