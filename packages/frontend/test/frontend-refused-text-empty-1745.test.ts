// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";
describe("refused text empty refusal", () => {
  it("says no reason was given when nothing readable arrives", () => {
    for (const refusal of ["", "   ", "___"]) {
      expect(refusedText(refusal)).toBe("Slop refused these picks: no reason was given. Check them and submit again.");
    }
  });
  it("still reads a known and an ordinary unknown refusal as before", () => {
    expect(refusedText("over_balance")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
    expect(refusedText("some_new_code")).toBe("Slop refused these picks: some new code. Check them and submit again.");
    expect(refusedText("__proto__")).toBe("Slop refused these picks:   proto  . Check them and submit again.");
  });
});
