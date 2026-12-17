import type { ArchivedOrdinarySource, ArchivedOrdinarySummary, HistoricalReplayReceipt, ReplayReference } from "@repo/points/corrections";
import type { SlopOctoberArchiveScope, SlopOctoberAssessmentCounts } from "@repo/points/live";
import type { OctoberSlopCut } from "./review.ts";

interface ArchiveReview {
  readonly sourceCommit: string;
  readonly reference: ReplayReference;
  readonly pointsBatch: string;
  readonly registryRevision: number;
  readonly manifestSha256: string;
  readonly enforcementGeneration: number;
  readonly cut: OctoberSlopCut;
}

const objectId = /^[a-f0-9]{40}$/u;
const digest = /^[a-f0-9]{64}$/u;

function archivedWinnerKeys(row: ArchivedOrdinarySource, scope: SlopOctoberArchiveScope) {
  const { repository } = scope.sourceAudit;
  return scope.winning.filter(({ award }) => award.sourceId === row.id).map(({ id, award }) => {
    if (award.sourceUrl !== `https://github.com/${repository}/pull/${row.number}` || award.occurredAt !== row.mergedAt) {
      throw new Error("An archived Slop source differs from its canonical Points winner.");
    }
    return { key: award.key, revisionId: id };
  }).sort((left, right) => left.key.localeCompare(right.key));
}

export function bindOctoberArchive(review: ArchiveReview, receipt: HistoricalReplayReceipt, scope: SlopOctoberArchiveScope,
  assessment: SlopOctoberAssessmentCounts): ArchivedOrdinarySummary {
  const audit = scope.sourceAudit;
  const { cut, reference } = review;
  if (receipt.schemaVersion !== "1" || receipt.mode !== "assessment-replay" || receipt.projectId !== "slopdotcash" ||
    receipt.sourceCommit !== review.sourceCommit || receipt.sourceRepositoryNodeId !== audit.repositoryNodeId ||
    receipt.sourceFrom !== audit.from || receipt.sourceThrough !== audit.through || receipt.sourceDigest !== scope.sourceDigest ||
    receipt.sourceCount !== audit.sources.length || receipt.expectedPointsDigest !== review.pointsBatch ||
    receipt.baselineRevisionCount !== cut.pointsRevisionCount || receipt.registryRevision !== review.registryRevision ||
    receipt.registryManifestSha256 !== review.manifestSha256 || receipt.enforcementGeneration !== review.enforcementGeneration ||
    receipt.jointThrough !== cut.jointThrough || receipt.legacyThrough !== cut.legacyThrough ||
    receipt.jointRecords !== assessment.jointRecords || receipt.legacyRecords !== assessment.legacyRecords ||
    receipt.replay.qualificationSha256 !== reference.qualificationSha256 || !digest.test(receipt.receiptDigest) ||
    typeof receipt.replay.privateReviewManifest !== "string" || receipt.replay.privateReviewManifest.length === 0) {
    throw new Error("The authenticated archive replay differs from the reviewed Slop cut.");
  }
  const archive = receipt.replay.archivedOrdinary;
  if (archive === undefined || !digest.test(archive.evidenceSha256)) {
    throw new Error("The authenticated replay has no resolved ordinary archive dispositions.");
  }
  const liveIds = new Set(scope.official.map(({ id }) => id));
  const liveNumbers = new Set(scope.official.map(({ number }) => number));
  const missing = new Set(scope.winning.map(({ award }) => award.sourceId).filter((id) => !liveIds.has(id)));
  const accepted = new Set(scope.official.map(({ acceptedSha }) => acceptedSha));
  const heads = new Set<string>();
  if (archive.sources.length === 0 || archive.sources.length !== missing.size) {
    throw new Error("The authenticated archive does not cover exactly the missing paying sources.");
  }
  for (const row of archive.sources) {
    if (!missing.delete(row.id) || liveNumbers.has(row.number) || accepted.has(row.acceptedSha) || heads.has(row.headSha) || accepted.has(row.headSha) || heads.has(row.acceptedSha) ||
      !Number.isSafeInteger(row.number) || row.number <= 0 || !objectId.test(row.headSha) || !objectId.test(row.acceptedSha) ||
      row.headSha === row.acceptedSha || row.mergedAt < audit.from || row.mergedAt >= audit.through) {
      throw new Error("An authenticated archived Slop source conflicts with the canonical census.");
    }
    liveNumbers.add(row.number);
    accepted.add(row.acceptedSha);
    heads.add(row.headSha);
    const expected = archivedWinnerKeys(row, scope);
    if (expected.length !== row.winners.length || expected.some(({ key, revisionId }, index) =>
      key !== row.winners[index]?.key || revisionId !== row.winners[index]?.revisionId)) {
      throw new Error("An archived Slop source has changed winning keys or revisions.");
    }
  }
  return archive;
}
