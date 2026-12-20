// spec/slopbot/marketplace.md, "Paid organization plans require 100 active Marketplace installs and free plans cover public repositories only"
import { describe, expect, it } from "vitest";
import { accountKindOf, planTierFromPrice } from "../src/marketplace/manifest.ts";

describe("marketplace account kind", () => {
  it("reads an organization account in another spelling as an organization", () => {
    expect(accountKindOf("Organization")).toBe("OrgAccount");
    expect(accountKindOf("organization")).toBe("OrgAccount");
    expect(accountKindOf(" Organization ")).toBe("OrgAccount");
    expect(accountKindOf("User")).toBe("UserAccount");
    expect(planTierFromPrice(4900, 0, "organization")).toBe("PaidOrgPlan");
    expect(planTierFromPrice(4900, 0, "User")).toBe("NoPlan");
    expect(planTierFromPrice(0, 0, "User")).toBe("FreePlan");
  });
});
