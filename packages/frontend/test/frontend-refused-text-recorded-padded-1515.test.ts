// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";
describe("refusal text recording spelling", () => {
  it("names a padded refusal the same as an ordinary one", () => {
    expect(refusedText(" Over-Balance ")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
    expect(refusedText("REASON MISSING")).toBe("Slop refused these picks: a pick needs a reason of 20 to 500 characters. Check them and submit again.");
    expect(refusedText("   ")).toBe("Slop refused these picks: the picks could not be read. Check them and submit again.");
  });
  it("still names an ordinary refusal as before", () => {
    expect(refusedText("over_balance")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
    expect(refusedText("some_new_code")).toBe("Slop refused these picks: some new code. Check them and submit again.");
    expect(refusedText("toString")).toBe("Slop refused these picks: toString. Check them and submit again.");
  });
});
