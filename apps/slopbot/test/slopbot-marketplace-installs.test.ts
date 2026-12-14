// spec/slopbot/marketplace.md, "Paid organization plans require 100 active Marketplace installs and free plans cover public repositories only"
import { describe, expect, it } from "vitest";
import { offeredPlansFor, paidTierUnlocked } from "../src/marketplace/manifest.ts";

describe("marketplace install counts", () => {
  it("offers no paid plan against an uncountable install count", () => {
    expect(offeredPlansFor("Organization", Number.NaN).map((plan) => plan.slug)).toEqual(["free"]);
    expect(offeredPlansFor("Organization", Number.POSITIVE_INFINITY).map((plan) => plan.slug)).toEqual(["free"]);
    expect(offeredPlansFor("Organization", 100.5).map((plan) => plan.slug)).toEqual(["free"]);
    expect(offeredPlansFor("Organization", -1).map((plan) => plan.slug)).toEqual(["free"]);
    expect(paidTierUnlocked(Number.NaN)).toBe(false);
    expect(paidTierUnlocked(99)).toBe(false);
    expect(paidTierUnlocked(100)).toBe(true);
    expect(offeredPlansFor("User", 1000).map((plan) => plan.slug)).toEqual(["free"]);
  });
});
