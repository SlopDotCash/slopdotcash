import { describe, expect, it } from "vitest";
import { limbsOf } from "../src/terms/asset.ts";
describe("padded base limbs", () => {
  it("a padded base amount still names its limbs", () => {
    expect(limbsOf(" 1000 ")).toEqual([0, 1]);
    expect(limbsOf("1000")).toEqual([0, 1]);
    expect(limbsOf("  ")).toEqual([]);
  });
});
