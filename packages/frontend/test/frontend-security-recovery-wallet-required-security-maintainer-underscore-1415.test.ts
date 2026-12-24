import { describe, expect, it } from "vitest";
import { canPay, recoveryStep } from "../src/screens/security/cases/labels.ts";

describe("a security recovery recorded with underscores", () => {
  it("still names its step and party", () => {
    expect(recoveryStep("wallet_required")).toEqual(["Reporter", "Confirm wallet"]);
    expect(recoveryStep("consent_required")).toEqual(["Reporter", "Accept visibility"]);
    expect(recoveryStep("fee_pending")).toEqual(["Payer", "Verify fee"]);
    expect(recoveryStep("retirement_unproven")).toEqual(["Slop review", "Manual review"]);
    expect(recoveryStep("payer_review")).toEqual(["Slop review", "Manual review"]);
    expect(recoveryStep("payment_found")).toEqual(["Payer", "Verify found payment"]);
    expect(recoveryStep("signature_required")).toEqual(["Payer", "Check expired request"]);
    expect(recoveryStep("history_check")).toEqual(["Payer", "Check expired request"]);
    expect(recoveryStep("wallet-required")).toEqual(["Reporter", "Confirm wallet"]);
    expect(recoveryStep("mystery_mode")).toEqual([null, "Awaiting expiry"]);
  });
  it("still reads who can pay", () => {
    expect(canPay({ viewerRoles: ["security_maintainer"] } as never)).toBe(true);
    expect(canPay({ viewerRoles: ["security-maintainer"] } as never)).toBe(true);
    expect(canPay({ viewerRoles: ["reporter"] } as never)).toBe(false);
  });
});
