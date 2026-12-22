// spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { bountyFundingLabel, eligibilityWord, projectHref } from "../src/screens/home/listing.ts";

describe("home listing recording spelling", () => {
  it("lists a padded listing the same as an ordinary one", () => {
    expect(projectHref({ slug: " eliza " })).toBe("/projects/eliza");
    expect(eligibilityWord({ eligibility: " Critical-Loss-Of-Funds " as never })).toBe("Critical");
    expect(bountyFundingLabel({ funding: { state: " Pledged " } } as never)).toBe(bountyFundingLabel({ funding: { state: "pledged" } } as never));
  });

  it("still lists an ordinary listing as before", () => {
    expect(projectHref({ slug: "eliza" })).toBe("/projects/eliza");
    expect(eligibilityWord({ eligibility: "finding" as never })).toBe("Finding");
    expect(bountyFundingLabel({ funding: { state: "open" } } as never)).not.toBe(bountyFundingLabel({ funding: { state: "pledged" } } as never));
  });
});
