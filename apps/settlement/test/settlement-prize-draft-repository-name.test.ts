// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { assert, describe, it } from "@effect/vitest";
import { type PrizeDraft, prizeDraftProblem } from "../src/prizes/record.ts";

const now = 1_800_057_600;
const DAY = 86_400;
const good: PrizeDraft = {
  title: "Agent contributors cup",
  description: "A prize for the contributors whose work the maintainers merged during the window.",
  repositories: ["SlopDotCash/slopdotcash", "elizaOS/eliza"],
  network: "base-mainnet",
  rule: "split",
  token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  statedAmount: "100000000",
  windowStart: now,
  windowEnd: now + 28 * DAY,
  payoutDays: 21,
  excludedLogins: ["someone"],
};
const problem = (repositories: readonly string[]) => prizeDraftProblem({ ...good, repositories }, now);

describe("prize draft repositories", () => {
  it('refuses a repository whose owner cannot be a GitHub login or whose name is a dot segment (spec/settlement/prizePots.md, "Story: Create a prize pot")', () => {
    for (const repositories of [["_owner/repo"], ["own.er/repo"], ["-owner/repo"], ["owner-/repo"], ["own--er/repo"], [`${"o".repeat(40)}/repo`], ["owner/."], ["owner/.."], [`owner/${"r".repeat(101)}`]])
      assert.strictEqual(problem(repositories), "repositories", repositories[0]);
  });

  it('keeps real owner and repository names accepted (spec/settlement/prizePots.md, "Story: Create a prize pot")', () => {
    assert.strictEqual(problem(good.repositories), null);
    assert.strictEqual(problem(["SlopDotCash/slopdotcash", "slopdotcash/SLOPDOTCASH"]), "repositories");
    assert.strictEqual(problem(["o/r0", "a-b/c_d.e-f", `${"o".repeat(39)}/${"r".repeat(100)}`]), null);
  });
});
