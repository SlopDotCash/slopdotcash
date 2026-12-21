// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { limbsOf } from "../src/terms/asset.ts";

describe("limb reading", () => {
  it("reads a padded amount as its limbs", () => {
    expect(limbsOf(" 1234567 ")).toEqual([567, 234, 1]);
    expect(limbsOf(" 0 ")).toEqual([0]);
    expect(limbsOf(" 12a ")).toEqual([]);
  });
});
