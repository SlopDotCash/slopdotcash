// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { cutText } from "../src/screens/prizes/text.ts";
describe("cut text fractional or infinite cut", () => {
  it("adds no line for a fraction, infinity, or an unsafe count", () => {
    expect(cutText(1.5)).toBe("");
    expect(cutText(2.5)).toBe("");
    expect(cutText(Number.POSITIVE_INFINITY)).toBe("");
    expect(cutText(1e21)).toBe("");
  });
  it("still reads a real cut as before", () => {
    expect(cutText(1)).toBe("1 more account with merged work fell outside the 500 paid.");
    expect(cutText(2)).toBe("2 more accounts with merged work fell outside the 500 paid.");
  });
});
