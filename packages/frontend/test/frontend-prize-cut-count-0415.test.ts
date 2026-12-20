// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { cutText } from "../src/screens/prizes/text.ts";

describe("unusable prize cut count", () => {
  it("reads as no accounts cut", () => {
    for (const cut of [Number.NaN, Number.POSITIVE_INFINITY, -3, 1.5, 0]) {
      expect(cutText(cut)).toBe("0 more accounts with merged work fell outside the 500 paid.");
    }
  });

  it("still names a real cut", () => {
    expect(cutText(1)).toBe("1 more account with merged work fell outside the 500 paid.");
    expect(cutText(2)).toBe("2 more accounts with merged work fell outside the 500 paid.");
  });
});
