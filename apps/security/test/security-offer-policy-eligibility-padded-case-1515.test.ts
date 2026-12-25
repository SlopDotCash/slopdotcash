import { describe, expect, it } from "vitest";
import { offerOf } from "../src/program/manifest.ts";

describe("security offer spelling reading", () => {
  it("reads padded, capitalised or underscored policy and eligibility as themselves", () => {
    const offer = offerOf({ status: "open", fundingPolicy: " After_Approval ", eligibility: "IN-SCOPE-SECURITY", amount: { grossMinor: "100" } });
    expect(offer.policy).toBe("AfterApproval");
    expect(offer.eligibility).toBe("InScopeSecurity");
    const plain = offerOf({ status: "open", amount: { grossMinor: "100" } });
    expect(plain.policy).toBe("Prefunded");
    expect(plain.eligibility).toBe("CriticalLossOfFunds");
  });
});
