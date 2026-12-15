// spec/slopbot/marketplace.md, "Paid organization plans require 100 active Marketplace installs and free plans cover public repositories only"
import { describe, expect, it } from "vitest";
import { planTierFromPrice } from "../src/marketplace/manifest.ts";

describe("planTierFromPrice listed price", () => {
  it("grants the paid plan only at the listed organization price", () => {
    expect(planTierFromPrice(100, 0, "Organization")).toBe("NoPlan");
    expect(planTierFromPrice(0, 49000, "Organization")).toBe("NoPlan");
    expect(planTierFromPrice(4901, 0, "Organization")).toBe("NoPlan");
  });
  it("still reads the listed, free and user plans", () => {
    expect(planTierFromPrice(4900, 49000, "Organization")).toBe("PaidOrgPlan");
    expect(planTierFromPrice(0, 0, "Organization")).toBe("FreePlan");
    expect(planTierFromPrice(4900, 0, "User")).toBe("NoPlan");
  });
});
