// spec/frontend/referralSettings.md, "A loaded account owns the displayed link and the editable draft"
import { describe, expect, it } from "vitest";
import { referralCodeToSave } from "../src/referrals/ReferralSettings.tsx";

describe("referral name saved", () => {
  it("saves the trimmed name that was checked", () => {
    expect(referralCodeToSave(" alice ")).toBe("alice");
    expect(referralCodeToSave("alice")).toBe("alice");
    expect(referralCodeToSave("   ")).toBe("");
  });
});
