// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { prizeDraftProblem, type PrizeDraft } from "../src/prizes/record.ts";

const draft: PrizeDraft = {
  title: "Prize pot",
  description: "A prize pot for merged work here.",
  repositories: ["a/b"],
  network: "robinhood-mainnet",
  rule: "split",
  token: "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae",
  statedAmount: (100n * 10n ** 18n).toString(),
  windowStart: 1_000_000,
  windowEnd: 1_000_000 + 86_400,
  payoutDays: 14,
  excludedLogins: [],
};

describe("prize draft window", () => {
  it("accepts a draft inside its window and refuses a past one", () => {
    expect(prizeDraftProblem(draft, 1_000_000)).toBeNull();
    expect(prizeDraftProblem(draft, 1_000_000 + 3 * 86_400)).toBe("window");
  });

  it("does not accept a draft against an unmeasurable now", () => {
    expect(prizeDraftProblem(draft, Number.NaN)).toBe("window");
    expect(prizeDraftProblem(draft, Number.NEGATIVE_INFINITY)).toBe("window");
    expect(prizeDraftProblem(draft, 1_000_000.5)).toBe("window");
  });
});
