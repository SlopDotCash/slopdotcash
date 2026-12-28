// spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"; spec/frontend/ownerMonthly.md, "Commitment, automatic-payment setting and reserve release each keep one recoverable attempt"
import { describe, expect, it } from "vitest";
import { automaticPaymentKey } from "../src/screens/funding/vault/automaticPaymentKey.ts";

describe("automatic monthly payment account key", () => {
  it("remounts the card when the account changes, so one manager's default, wallet and review cannot carry to the next (spec/frontend/composition.md, \"Account changes erase drafts and preserve every child invariant\")", () => {
    expect(automaticPaymentKey(7)).not.toBe(automaticPaymentKey(8));
    expect(automaticPaymentKey(7)).toBe(automaticPaymentKey(7));
  });
});
