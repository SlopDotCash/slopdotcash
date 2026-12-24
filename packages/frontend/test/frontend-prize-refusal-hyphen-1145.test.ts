import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";

describe("a prize refusal recorded with hyphens or spaces", () => {
  it("still names its reason", () => {
    expect(refusedText("over-balance")).toContain("they add up to more than the prize's free balance");
    expect(refusedText("Over Balance")).toBe(refusedText("over_balance"));
    expect(refusedText("past-deadline")).toContain("the payout deadline has passed");
    expect(refusedText("over_balance")).toContain("they add up to more than the prize's free balance");
  });
  it("still echoes an unknown code in plain words", () => {
    expect(refusedText("mystery_code")).toContain("mystery code");
  });
});
