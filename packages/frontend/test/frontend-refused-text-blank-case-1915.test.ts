// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";
describe("prize refusal blank or differently cased", () => {
  it("reads a known refusal by its plain wording and a blank one plainly", () => {
    expect(refusedText(" Over_Balance ")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
    expect(refusedText("PAST_DEADLINE")).toBe("Slop refused these picks: the payout deadline has passed. Check them and submit again.");
    expect(refusedText("")).toBe("Slop refused these picks. Check them and submit again.");
    expect(refusedText("   ")).toBe("Slop refused these picks. Check them and submit again.");
  });
  it("still reads an ordinary refusal as before", () => {
    expect(refusedText("over_balance")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
    expect(refusedText("some_new_code")).toBe("Slop refused these picks: some new code. Check them and submit again.");
    expect(refusedText("toString")).toBe("Slop refused these picks: toString. Check them and submit again.");
  });
});
