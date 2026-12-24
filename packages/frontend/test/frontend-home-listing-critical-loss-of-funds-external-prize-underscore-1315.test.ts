import { describe, expect, it } from "vitest";
import { bountyFundingLabel, cardNote, eligibilityWord, openOffers } from "../src/screens/home/listing.ts";

const bounty = (eligibility: string, state: string) => ({ eligibility, funding: { state } }) as never;
const project = (status: string, bountyStatus: string) =>
  ({ status, securityBounty: { status: bountyStatus, closesAt: null } }) as never;

describe("a home card recorded in another spelling", () => {
  it("still names its eligibility and bounty funding", () => {
    expect(eligibilityWord(bounty("critical_loss_of_funds", "pledged"))).toBe("Critical");
    expect(eligibilityWord(bounty("in_scope_security", "pledged"))).toBe("Finding");
    expect(bountyFundingLabel(bounty("critical-loss-of-funds", "Pledged"))).toBe(bountyFundingLabel(bounty("critical-loss-of-funds", "pledged")));
  });
  it("still shows its committed review budget note", () => {
    const note = (fundingState: string) => cardNote({ reward: { reviewBudget: { fundingState, committedMinor: 5_000_000n } } } as never);
    expect(note("Committed")).toBe(note("committed"));
    expect(note("committed")).toBeDefined();
  });
  it("still lists an active project with an open bounty as an open offer", () => {
    expect(openOffers([project("Active", "Open")])).toHaveLength(1);
    expect(openOffers([project("active", "open")])).toHaveLength(1);
    expect(openOffers([project("Paused", "Open")])).toHaveLength(0);
  });
});
