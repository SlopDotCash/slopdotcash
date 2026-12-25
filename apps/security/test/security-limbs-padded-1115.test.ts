// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { limbsOf } from "../src/terms/asset.ts";

describe("base-unit limbs spelling reading", () => {
  it("reads a padded base-unit amount as its limbs", () => {
    expect(limbsOf("1234567")).toEqual([567, 234, 1]);
    expect(limbsOf(" 001234567 ")).toEqual([567, 234, 1]);
    expect(limbsOf("0")).toEqual([0]);
    expect(limbsOf("1.5")).toEqual([]);
    expect(limbsOf("x")).toEqual([]);
  });
});
