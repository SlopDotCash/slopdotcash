// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { cutText, refusedText } from "../src/screens/prizes/text.ts";

describe("prize text", () => {
  it("names a blank refusal instead of leaving a gap in the sentence", () => {
    for (const refusal of ["", "   ", "___"]) {
      expect(refusedText(refusal)).toBe("Slop refused these picks: the picks could not be read. Check them and submit again.");
    }
    expect(refusedText("over_balance")).toContain("more than the prize's free balance");
    expect(refusedText("some_new_code")).toBe("Slop refused these picks: some new code. Check them and submit again.");
  });

  it("counts an impossible cut as none instead of printing it", () => {
    for (const cut of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5]) {
      expect(cutText(cut)).toBe("0 more accounts with merged work fell outside the 500 paid.");
    }
    expect(cutText(1)).toBe("1 more account with merged work fell outside the 500 paid.");
    expect(cutText(3)).toBe("3 more accounts with merged work fell outside the 500 paid.");
  });
});
