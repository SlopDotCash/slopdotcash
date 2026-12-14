// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { prizeDraftProblem, type PrizeDraft } from "../src/prizes/record.ts";

const now = 1_800_000_000;
const draft: PrizeDraft = {
  title: "Prize pot",
  description: "A prize pot for merged work.",
  repositories: ["acme/widget"],
  network: "base-mainnet",
  rule: "split",
  token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  statedAmount: "100000000",
  windowStart: now,
  windowEnd: now + 86_400,
  payoutDays: 14,
  excludedLogins: ["Alice", "alice"],
};

describe("settlement prize draft exclusions", () => {
  it("an excluded login named twice in another case is one exclusion", () => {
    expect(prizeDraftProblem(draft, now)).toBe("excluded");
    expect(prizeDraftProblem({ ...draft, excludedLogins: ["Alice", "bob"] }, now)).toBeNull();
  });
});
