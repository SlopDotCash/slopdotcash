import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";

describe("prize refusal codes in capitals or with hyphens", () => {
  it("still reads as the reason for the refusal", () => {
    const reason = "Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.";
    expect(refusedText("OVER_BALANCE")).toBe(reason);
    expect(refusedText("over-balance")).toBe(reason);
    expect(refusedText("over_balance")).toBe(reason);
    expect(refusedText("mystery_code")).toBe("Slop refused these picks: mystery code. Check them and submit again.");
  });
});
