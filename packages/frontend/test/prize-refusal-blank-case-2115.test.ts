// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";

describe("prize pick refusal text spelling", () => {
  it("names the reason for a capitalised or padded refusal code", () => {
    const expected = "Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.";
    expect(refusedText("OVER_BALANCE")).toBe(expected);
    expect(refusedText(" over_balance ")).toBe(expected);
  });

  it("says the picks could not be read for a blank refusal and keeps an unknown code as written", () => {
    expect(refusedText("")).toBe("Slop refused these picks: the picks could not be read. Check them and submit again.");
    expect(refusedText("   ")).toBe("Slop refused these picks: the picks could not be read. Check them and submit again.");
    expect(refusedText("some_new_code")).toBe("Slop refused these picks: some new code. Check them and submit again.");
    expect(refusedText("over_balance")).toBe("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.");
  });
});
