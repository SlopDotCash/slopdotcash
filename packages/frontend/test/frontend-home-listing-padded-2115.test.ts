// spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { bountyFundingLabel, cardNote, compactPrizeLabel, eligibilityWord, imageOf, offerHref, openOffers, ownerDescription, projectsViewAt } from "../src/screens/home/listing.ts";

const project = (padded: boolean) => ({
  slug: padded ? " proj " : "proj",
  status: padded ? " Active " : "active",
  listingTier: padded ? " Featured " : "featured",
  reward: { kind: padded ? " Monthly-Pool " : "monthly-pool", monthlyCapMinor: 0n, monthlyCapDisplay: padded ? " $0 " : "$0" },
  repositories: [{ id: padded ? " owner/repo " : "owner/repo", aliases: padded ? [" ", " owner/repo "] : ["owner/repo"] }],
  image: padded ? "  " : "",
  securityBounty: {
    rewardMode: padded ? " Separate " : "separate",
    status: padded ? " Open " : "open",
    eligibility: padded ? " Critical-Loss-Of-Funds " : "critical-loss-of-funds",
    amount: { grossMinor: 1000000n, decimals: 6 },
    closesAt: null,
    funding: { state: padded ? " Pledged " : "pledged" },
  },
});

describe("home listing recording spelling", () => {
  it("lists a padded project the same as an ordinary one", () => {
    expect(openOffers([project(true)] as never)).toHaveLength(1);
    expect(offerHref(project(true) as never)).toBe(offerHref(project(false) as never));
    expect(eligibilityWord(project(true).securityBounty as never)).toBe("Critical");
    expect(bountyFundingLabel(project(true).securityBounty as never)).toBe(bountyFundingLabel(project(false).securityBounty as never));
    expect(compactPrizeLabel("$1,000 prize")).toBe("$1k prize");
    expect(imageOf(project(true) as never)).toBe(imageOf(project(false) as never));
    expect(projectsViewAt(new URL("https://slop.cash/?projects=%20all%20"))).toBe(projectsViewAt(new URL("https://slop.cash/?projects=all")));
    expect(ownerDescription({ description: " hello ", funding: { monthlyPool: false } } as never)).toBe("hello");
    expect(cardNote({ reward: { reviewBudget: { fundingState: " Committed ", committedMinor: 1500000n } } } as never)).toBe(cardNote({ reward: { reviewBudget: { fundingState: "committed", committedMinor: 1500000n } } } as never));
  });

  it("still lists no offer for a paused project", () => {
    expect(openOffers([{ ...project(true), status: " Paused " }] as never)).toHaveLength(0);
  });
});
