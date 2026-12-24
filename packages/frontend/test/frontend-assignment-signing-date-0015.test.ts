// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { describe, expect, it } from "vitest";
import { emptyProposal, type Proposal } from "../src/flows/projects/proposal.ts";
import { proposalErrors } from "../src/screens/setup/proposal/form.ts";

const sponsorOwned = (assignmentSignedAt: string): Proposal => ({
  ...emptyProposal,
  copyrightModel: "sponsor-owned",
  legalHolder: "Acme Holdings",
  assignmentAssignee: "Acme Holdings",
  assignmentUrl: "https://example.org/assignment",
  assignmentDigest: "b".repeat(64),
  assignmentVersion: "v1",
  assignmentSignedAt,
});

describe("assignment signing date", () => {
  it.each(["not-a-date", "2026-02-30T10:00", "2026-04-31T10:00", ""])(
    "refuses the signing date %j instead of letting it record blank",
    (value) => {
      expect(proposalErrors(sponsorOwned(value)).assignmentSignedAt).toBe("Enter the signing date and time.");
    },
  );

  it.each(["2026-11-01T10:00", "2026-11-01T00:00:00.000Z", "2024-02-29T10:00"])(
    "keeps the real signing date %j",
    (value) => {
      expect(proposalErrors(sponsorOwned(value)).assignmentSignedAt).toBeUndefined();
    },
  );
});
