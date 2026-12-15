// spec/settlement/octoberImport.md, "An apply run writes only under the reviewed digest, current main and the production lock"
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decodeOctoberReviewedPacket, octoberApprovedTermsDigest } from "../src/october/review.ts";
const digest = "ab".repeat(32);
const packet = (login: string) => {
  const body = {
    schemaVersion: "1", kind: "reconciled-october-accepted-work", period: "2026-10",
    through: "2026-11-01T00:00:00.000Z", approvedTermsSha256: octoberApprovedTermsDigest,
    producerGithubId: "1", reviewerGithubId: "2", reviewedAt: "2026-11-14T00:00:00.000Z",
    enforcementGeneration: 0,
    evidence: { census: digest, assessmentJournal: digest, pointsBatch: digest, attribution: digest, duplicateCredit: digest, protectedHistory: digest, eligibility: digest },
    projects: [{
      id: "slopdotcash", revision: 1, manifestSha256: digest, from: "2026-10-01T00:00:00.000Z",
      reconciliation: "complete",
      identities: [{ githubUserId: "1", githubNodeId: "MDQ6VXNlcjE=", login }],
      weights: [{ githubUserId: "1", acceptedWorkPoints: 1, eligible: true }],
    }],
  };
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  return () => decodeOctoberReviewedPacket(bytes, createHash("sha256").update(bytes).digest("hex"));
};
describe("october login hyphen", () => {
  it("a login edged or doubled with hyphens is no GitHub login", () => {
    expect(packet("-bad")).toThrow("Invalid reviewed identity.");
    expect(packet("bad-")).toThrow("Invalid reviewed identity.");
    expect(packet("ba--d")).toThrow("Invalid reviewed identity.");
  });
  it("a hyphenated login still reads", () => {
    expect(packet("good-login")().projects[0]?.identities[0]?.login).toBe("good-login");
  });
});
