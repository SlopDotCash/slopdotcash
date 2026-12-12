import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { decodeOctoberReviewedPacket, octoberApprovedTermsDigest, octoberPeriod, octoberThrough } from "../src/october/review.ts";

const actor = (githubUserId: string, login: string) => ({
  githubUserId,
  githubNodeId: Buffer.from(`04:User${githubUserId}`).toString("base64"),
  login,
});

function packetWithLogin(login: string) {
  const first = actor("42", login);
  const second = actor("43", "demo-43");
  return {
    schemaVersion: "1",
    kind: "reconciled-october-accepted-work",
    period: octoberPeriod,
    through: octoberThrough,
    approvedTermsSha256: octoberApprovedTermsDigest,
    producerGithubId: "101",
    reviewerGithubId: "102",
    reviewedAt: "2026-11-14T10:04:05.000Z",
    enforcementGeneration: 1,
    evidence: {
      census: "1".repeat(64),
      assessmentJournal: "1".repeat(64),
      pointsBatch: "2".repeat(64),
      attribution: "1".repeat(64),
      duplicateCredit: "1".repeat(64),
      protectedHistory: "1".repeat(64),
      eligibility: "1".repeat(64),
    },
    projects: [{
      id: "eliza",
      revision: 6,
      manifestSha256: "3".repeat(64),
      from: "2026-10-01T00:00:00.000Z",
      reconciliation: "complete",
      identities: [first, second],
      weights: [
        { githubUserId: first.githubUserId, acceptedWorkPoints: 60, eligible: true },
        { githubUserId: second.githubUserId, acceptedWorkPoints: 0, eligible: false },
      ],
    }],
  };
}

function review(login: string) {
  const bytes = new TextEncoder().encode(JSON.stringify(packetWithLogin(login)));
  return decodeOctoberReviewedPacket(bytes, createHash("sha256").update(bytes).digest("hex"));
}

it('reads a reviewed October identity naming a GitHub login (spec/settlement/octoberImport.md, "An apply run writes only under the reviewed digest, current main and the production lock")', () => {
  expect(review("demo-42").projects[0]?.identities[0]?.login).toBe("demo-42");
});

it('refuses a reviewed October identity whose login is not a GitHub login (spec/settlement/octoberImport.md, "An apply run writes only under the reviewed digest, current main and the production lock")', () => {
  for (const login of ["-demo", "demo-", "de--mo", "---"]) {
    expect(() => review(login)).toThrow("Invalid reviewed identity.");
  }
});
