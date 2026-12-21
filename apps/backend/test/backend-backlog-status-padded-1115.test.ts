// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { backlogJudged } from "../src/projects/backlogRule.ts";

describe("backlog project reading", () => {
  it("judges a padded, cased active monthly-pool project", () => {
    expect(backlogJudged({ status: " Active ", listingTier: " Listed ", reward: { kind: " Monthly-Pool " } }, 0)).toBe(true);
    expect(backlogJudged({ status: "active", listingTier: " Retired ", reward: { kind: "monthly-pool" } }, 0)).toBe(false);
    expect(backlogJudged({ status: " ", reward: { kind: "monthly-pool" } }, 0)).toBe(false);
  });
});
