// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { bountyFundingLabel, eligibilityWord, projectHref } from "../src/screens/home/listing.ts";

describe("home listing recording spelling", () => {
  it("reads a padded bounty the same as an ordinary one", () => {
    expect(eligibilityWord({ eligibility: " Critical-Loss-Of-Funds " } as never)).toBe("Critical");
    expect(eligibilityWord({ eligibility: "in-scope-security" } as never)).toBe("Finding");
    expect(bountyFundingLabel({ funding: { state: " Pledged " } } as never)).toBe("Pledged");
    expect(bountyFundingLabel({ funding: { state: "funded" } } as never)).toBe("Funded");
  });

  it("links a padded slug to its own address", () => {
    expect(projectHref({ slug: " slopdotcash " })).toBe("/projects/slopdotcash");
    expect(projectHref({ slug: "slopdotcash" })).toBe("/projects/slopdotcash");
  });
});
