// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { prizeDraftProblem, type PrizeDraft } from "../src/prizes/record.ts";

const now = 1_800_000_000;
const draft = (excludedLogins: string[]): PrizeDraft => ({
  title: "Prize pot",
  description: "A prize pot for merged work.",
  repositories: ["owner/repo"],
  network: "robinhood-mainnet",
  rule: "split",
  token: "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae",
  statedAmount: (100n * 10n ** 18n).toString(),
  windowStart: now,
  windowEnd: now + 30 * 86_400,
  payoutDays: 14,
  excludedLogins,
});

describe("excluded login duplicate", () => {
  it("one login excluded twice in either case is a problem", () => {
    expect(prizeDraftProblem(draft(["Alice", "alice"]), now)).toBe("excluded");
  });
  it("distinct excluded logins still pass", () => {
    expect(prizeDraftProblem(draft(["alice", "bob"]), now)).toBeNull();
    expect(prizeDraftProblem(draft([]), now)).toBeNull();
  });
});
