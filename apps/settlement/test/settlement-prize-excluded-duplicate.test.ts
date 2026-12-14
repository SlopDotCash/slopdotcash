// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { type PrizeDraft, prizeDraftProblem } from "../src/prizes/record.ts";

const now = 1_800_000_000;
const good: PrizeDraft = {
  title: "Agent contributors cup",
  description: "A prize for the contributors whose work the maintainers merged during the window.",
  repositories: ["SlopDotCash/slopdotcash"],
  network: "base-mainnet",
  rule: "split",
  token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  statedAmount: "100000000",
  windowStart: now,
  windowEnd: now + 30 * 86_400,
  payoutDays: 14,
  excludedLogins: ["someone"],
};

describe("prize draft excluded logins", () => {
  it("refuses the same excluded login named twice in either case", () => {
    expect(prizeDraftProblem({ ...good, excludedLogins: ["Alice", "alice"] }, now)).toBe("excluded");
    expect(prizeDraftProblem({ ...good, excludedLogins: ["alice", "alice"] }, now)).toBe("excluded");
  });

  it("still accepts distinct excluded logins", () => {
    expect(prizeDraftProblem({ ...good, excludedLogins: ["Alice", "bob"] }, now)).toBeNull();
    expect(prizeDraftProblem(good, now)).toBeNull();
  });
});
