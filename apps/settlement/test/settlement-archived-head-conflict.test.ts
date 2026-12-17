import { describe, expect, it } from "vitest";
import { bindOctoberArchive } from "../src/october/archiveEvidence.ts";
const sha = (c: string) => c.repeat(40);
const digest = "d".repeat(64);
function fixture(heads: string[]) {
  const rows = heads.map((headSha, i) => ({ id: `id${i}`, number: 100 + i, headSha, acceptedSha: sha(String(i + 1)), mergedAt: "2026-10-15T00:00:00Z", winners: [{ key: `k${i}`, revisionId: `r${i}` }] }));
  const review = { sourceCommit: sha("a"), reference: { qualificationSha256: digest }, pointsBatch: digest, registryRevision: 1, manifestSha256: digest, enforcementGeneration: 1, cut: { pointsRevisionCount: 2, jointThrough: "2026-11-01", legacyThrough: "2026-11-01" } };
  const receipt = { schemaVersion: "1", mode: "assessment-replay", projectId: "slopdotcash", sourceCommit: sha("a"), sourceRepositoryNodeId: "node", sourceFrom: "2026-10-01", sourceThrough: "2026-11-01", sourceDigest: digest, sourceCount: 0, expectedPointsDigest: digest, baselineRevisionCount: 2, registryRevision: 1, registryManifestSha256: digest, enforcementGeneration: 1, jointThrough: "2026-11-01", legacyThrough: "2026-11-01", jointRecords: 1, legacyRecords: 1, receiptDigest: digest, replay: { qualificationSha256: digest, privateReviewManifest: "m", archivedOrdinary: { evidenceSha256: digest, sources: rows } } };
  const scope = { sourceDigest: digest, sourceAudit: { repository: "o/r", repositoryNodeId: "node", from: "2026-10-01", through: "2026-11-01", sources: [] }, official: [], winning: rows.map((row, i) => ({ id: `r${i}`, award: { sourceId: row.id, sourceUrl: `https://github.com/o/r/pull/${row.number}`, occurredAt: row.mergedAt, key: `k${i}` } })) };
  return [review, receipt, scope, { jointRecords: 1, legacyRecords: 1 }] as never[];
}
describe("archived head conflict", () => {
  it("an archived source head naming another source conflicts", () => {
    expect(() => bindOctoberArchive(...fixture([sha("a"), sha("a")]))).toThrow();
    expect(bindOctoberArchive(...fixture([sha("a"), sha("b")])).sources).toHaveLength(2);
  });
});
