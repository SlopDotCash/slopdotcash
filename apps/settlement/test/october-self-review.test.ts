// spec/settlement/octoberImport.md, "An apply run writes only under the reviewed digest, current main and the production lock"
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { decodeOctoberReviewedPacket, octoberApprovedTermsDigest, octoberPeriod, octoberThrough } from "../src/october/review.ts";

const actor = (githubUserId: string) => ({
  githubUserId,
  githubNodeId: Buffer.from(`04:User${githubUserId}`).toString("base64"),
  login: `demo-${githubUserId}`,
});
const packet = {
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
    identities: [actor("42"), actor("43")],
    weights: [
      { githubUserId: "42", acceptedWorkPoints: 60, eligible: true },
      { githubUserId: "43", acceptedWorkPoints: 0, eligible: false },
    ],
  }],
};

function review(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return decodeOctoberReviewedPacket(bytes, createHash("sha256").update(bytes).digest("hex"));
}

test("an October packet reviewed by its own producer is refused", () => {
  assert.equal(review(packet).reviewerGithubId, "102");
  assert.throws(() => review({ ...packet, reviewerGithubId: packet.producerGithubId }), /identity or checkpoint/);
});
