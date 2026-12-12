// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { emptyProposal } from "../src/flows/projects/proposal.ts";
import { proposalErrors } from "../src/screens/setup/proposal/form.ts";

const sponsorOwned = {
  ...emptyProposal,
  copyrightModel: "sponsor-owned",
  legalHolder: "Acme Inc",
  assignmentAssignee: "Acme Inc",
  assignmentUrl: "https://example.org/instrument",
  assignmentDigest: "a".repeat(64),
  assignmentVersion: "v1",
};

describe("the assignment signing date", () => {
  it("refuses a signing date that is not a real date and time", () => {
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "garbage-date" }).assignmentSignedAt).toBe("Enter the signing date and time.");
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "   " }).assignmentSignedAt).toBe("Enter the signing date and time.");
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "2026-02-30T10:00" }).assignmentSignedAt).toBe("Enter the signing date and time.");
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "2026" }).assignmentSignedAt).toBe("Enter the signing date and time.");
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "2026-01-01" }).assignmentSignedAt).toBe("Enter the signing date and time.");
  });

  it("still accepts a real signing date and time", () => {
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "2026-01-01T10:00" }).assignmentSignedAt).toBeUndefined();
    expect(proposalErrors({ ...sponsorOwned, assignmentSignedAt: "2026-11-01T00:00:00.000Z" }).assignmentSignedAt).toBeUndefined();
  });
});
