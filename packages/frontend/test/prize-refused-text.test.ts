// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";

describe("prize pick refusal text", () => {
  it("names a known refusal and humanizes an unknown one", () => {
    expect(refusedText("over_balance")).toBe(
      "Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.",
    );
    expect(refusedText("some_new_code")).toBe(
      "Slop refused these picks: some new code. Check them and submit again.",
    );
  });

  it("does not resolve an unknown refusal through Object.prototype", () => {
    for (const refusal of ["toString", "constructor", "hasOwnProperty"]) {
      expect(refusedText(refusal)).toBe(
        `Slop refused these picks: ${refusal}. Check them and submit again.`,
      );
    }
    expect(refusedText("__proto__")).toBe(
      "Slop refused these picks:   proto  . Check them and submit again.",
    );
  });
});
