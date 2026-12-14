// spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"; spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist"; spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets"; spec/security/admission.md, "Acquisition binds one shallow fetch of the exact commit"
import { sha256Of } from "@repo/platform/git/bytes";
import type { PrimaryOutcome, SpecialistOutcome } from "../../../gen/security__admission.ts";
import { type Execution, type ScanResult, type ScanReview, resultProblems, scanSchema, specialistRequired } from "../../admission/result.ts";
import { refusalInventory } from "../inspect/inspection.ts";
import { SCAN_SURFACES, SCAN_THREATS, type RepositoryInspection, sanitizeResultText } from "../inspect/model.ts";
import { SCAN_PROMPT_REVISION, SCAN_REVIEW_AREAS, type ScannerEvidence } from "../providers/review.ts";

export interface QueuedScan {
  readonly assessmentId: string;
  readonly projectId: string;
  readonly revision: number;
  readonly manifestSha256: string;
  readonly commitSha: string;
  readonly templateSha256: string;
  readonly repository: string;
}

export interface Composed {
  readonly result: ScanResult;
  readonly report: Uint8Array;
  readonly inventory: Uint8Array;
}

const encoder = new TextEncoder();

export const coveredByBoundedScan: ReadonlySet<string> = new Set(["execution-dependencies-and-release-assets-not-acquired", "skill-template-inputs-not-acquired", "runtime-and-model-review-not-performed"]);

/** @throws {never} */
export function scanReview(evidence: ScannerEvidence): ScanReview {
  const completed = evidence.review.status === "completed";
  const covered = (area: (typeof SCAN_REVIEW_AREAS)[number]) => {
    const state = evidence.verifiedCoverage === undefined ? evidence.coverage?.[area] : evidence.verifiedCoverage[area];
    return state === "complete" || state === "outside-revision";
  };
  const risk = !completed
    ? null
    : evidence.review.verdict === "malicious-suspected" || evidence.findings.some((finding) => finding.severity === "high" || finding.severity === "critical")
      ? "high"
      : evidence.coverage === null || SCAN_REVIEW_AREAS.some((area) => !covered(area)) || evidence.findings.some((finding) => finding.severity === "medium")
        ? "ambiguous"
        : "low";
  return {
    provider: evidence.review.provider,
    model: evidence.review.model,
    promptPolicyRevision: evidence.review.promptPolicyRevision,
    inputManifestSha256: evidence.review.inputManifestSha256,
    runId: evidence.review.runId,
    status: evidence.review.status,
    verdict: completed ? evidence.review.verdict : null,
    risk,
    findingCount: evidence.review.findingCount,
  };
}

/** @throws {never} */
export function primaryOutcome(review: ScanReview): PrimaryOutcome {
  if (review.status !== "completed") return "PrimaryDeclined";
  if (review.risk === "high") return "PrimaryBlocking";
  return review.verdict !== "no-findings" || review.risk !== "low" ? "PrimaryEscalate" : "PrimaryClean";
}

/** @throws {never} */
export function specialistOutcome(review: ScanReview): SpecialistOutcome {
  if (review.status !== "completed") return "SpecialistDeclined";
  return review.risk === "high" ? "SpecialistBlocking" : "SpecialistClean";
}

/** @throws {never} */
export function truncateVisibilityGap(gap: string): string {
  return sanitizeResultText(gap, 300, "visibility-gap");
}

/** @throws {never} */
export function composeAcquisitionRefusal(input: { readonly queued: QueuedScan; readonly reason: string; readonly primaryModel: string; readonly policyVersion: string; readonly runId: string; readonly startedAt: string; readonly completedAt: string }): Composed {
  const { inventory, inventorySha256, visibilityGaps } = refusalInventory(input.reason);
  const report = encoder.encode(
    JSON.stringify({ schemaVersion: "slop-scan-acquisition-refusal-v1", assessmentId: input.queued.assessmentId, reason: input.reason, acquiredFilesInspected: 0, modelReviewStarted: false, inventorySha256 }),
  );
  const result: ScanResult = {
    schemaVersion: scanSchema,
    assessmentId: input.queued.assessmentId,
    projectId: input.queued.projectId,
    revision: input.queued.revision,
    manifestSha256: input.queued.manifestSha256,
    disposition: "incomplete",
    policyVersion: input.policyVersion,
    assessed: { repository: input.queued.repository, commitSha: input.queued.commitSha, templateSha256: input.queued.templateSha256, inputManifestSha256: inventorySha256, dependencyLocks: [] },
    scan: { runId: input.runId, startedAt: input.startedAt, completedAt: input.completedAt, reportSha256: sha256Of(report) },
    coverage: Object.fromEntries(SCAN_SURFACES.map((surface) => [surface, { state: "unsupported", items: 0 }])) as ScanResult["coverage"],
    checks: Object.fromEntries(SCAN_THREATS.map((threat) => [threat, "not-run"])) as ScanResult["checks"],
    visibilityGaps: [...visibilityGaps],
    execution: null,
    reusedAssessmentId: null,
    primaryReview: {
      provider: "surplus",
      model: input.primaryModel,
      promptPolicyRevision: SCAN_PROMPT_REVISION,
      inputManifestSha256: inventorySha256,
      runId: `not-started-${input.runId}`,
      status: "not-started",
      verdict: null,
      risk: null,
      findingCount: 0,
    },
    specialistReview: null,
    artifacts: [],
    findings: [],
    confirmation: null,
  };
  return { result, report, inventory };
}

export interface ScanComposition {
  readonly result: ScanResult;
  readonly report: Uint8Array;
  readonly needsSpecialist: boolean;
  readonly ambiguous: boolean;
  readonly uncovered: number;
}

const seriousSeverities = new Set(["medium", "high", "critical"]);

interface TrustedExecutions {
  readonly clean: Map<string, ReadonlySet<string>>;
  readonly dirty: ReadonlySet<string>;
}

/** @throws {never} */
function trustedCleanExecutions(inspection: RepositoryInspection, trustedItemSha256s: ReadonlySet<string>): TrustedExecutions {
  const clean = new Map<string, Set<string>>();
  const dirty = new Set<string>();
  for (const item of inspection.items) {
    if (!item.id.startsWith("execution:")) continue;
    if (!trustedItemSha256s.has(item.sha256)) continue;
    let value: unknown;
    try {
      value = JSON.parse(item.text) as unknown;
    } catch {
      continue;
    }
    if (typeof value !== "object" || value === null) continue;
    const { schema, runId, internetEnabled, artifactSha256, status, exitCode, outputComplete } = value as { schema?: unknown; runId?: unknown; internetEnabled?: unknown; artifactSha256?: unknown; status?: unknown; exitCode?: unknown; outputComplete?: unknown };
    if (schema !== "slop-isolated-artifact-v1" || typeof runId !== "string" || item.id !== `execution:${runId}` || internetEnabled !== false) continue;
    if (typeof artifactSha256 !== "string") continue;
    if (status !== "exited" || exitCode !== 0 || outputComplete !== true) {
      dirty.add(artifactSha256);
      continue;
    }
    const ids = clean.get(artifactSha256);
    if (ids === undefined) clean.set(artifactSha256, new Set([item.id]));
    else ids.add(item.id);
  }
  return { clean, dirty };
}

/** @throws {never} */
export function deterministicAmbiguity(result: ScanResult): boolean {
  return specialistRequired({ ...result, primaryReview: { ...result.primaryReview, verdict: "no-findings", risk: "low" } });
}

export class ReviewInventoryMismatch extends Error {
  override readonly name = "ReviewInventoryMismatch";
}

/** @throws {ReviewInventoryMismatch} */
export function composeScanResult(input: {
  readonly queued: QueuedScan;
  readonly inspection: RepositoryInspection;
  readonly policyVersion: string;
  readonly runId: string;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly primary: ScannerEvidence;
  readonly specialist: ScannerEvidence | null;
  readonly execution: Execution | null;
  readonly executionEvidenceSha256s: ReadonlyArray<string>;
  readonly executionItemSha256s: ReadonlyArray<string>;
  readonly sourceInventorySha256: string;
}): ScanComposition {
  const { inspection } = input;
  for (const scanner of [input.primary, input.specialist]) if (scanner !== null && scanner.review.inputManifestSha256 !== inspection.inventorySha256) throw new ReviewInventoryMismatch("A review read another inventory");
  const uniqueGaps = [...new Set([...inspection.visibilityGaps, ...input.primary.visibilityGaps, ...(input.specialist?.visibilityGaps ?? [])])];
  const overflowNotes = [
    ...(inspection.dependencyLocks.length > 200 ? ["More than 200 dependency locks"] : []),
    ...(inspection.findings.length > 200 ? ["More than 200 scan findings"] : []),
    ...(inspection.artifacts.length > 500 ? ["More than 500 scan artifacts"] : []),
  ];
  const truncationNotes = [...overflowNotes, ...(uniqueGaps.length + overflowNotes.length > 50 ? ["More than 50 visibility gaps"] : [])];
  const report = encoder.encode(
    JSON.stringify({
      schemaVersion: "slop-scan-report-v2",
      assessmentId: input.queued.assessmentId,
      sourceInventorySha256: input.sourceInventorySha256,
      inventorySha256: inspection.inventorySha256,
      findings: inspection.findings,
      downloads: inspection.downloads,
      execution: input.execution,
      executionEvidenceSha256s: input.executionEvidenceSha256s,
      visibilityGaps: inspection.visibilityGaps,
      reviews: [input.primary, ...(input.specialist === null ? [] : [input.specialist])],
    }),
  );
  const composed: ScanResult = {
    schemaVersion: scanSchema,
    assessmentId: input.queued.assessmentId,
    projectId: input.queued.projectId,
    revision: input.queued.revision,
    manifestSha256: input.queued.manifestSha256,
    disposition: "clean",
    policyVersion: input.policyVersion,
    assessed: {
      repository: input.queued.repository,
      commitSha: input.queued.commitSha,
      templateSha256: input.queued.templateSha256,
      inputManifestSha256: inspection.inventorySha256,
      sourceInventorySha256: input.sourceInventorySha256,
      dependencyLocks: inspection.dependencyLocks.slice(0, 200).map((lock) => ({ ...lock, path: sanitizeResultText(lock.path, 500, lock.sha256) })),
    },
    scan: { runId: input.runId, startedAt: input.startedAt, completedAt: input.completedAt, reportSha256: sha256Of(report) },
    coverage: inspection.coverage,
    checks: inspection.checks,
    visibilityGaps: [...uniqueGaps.slice(0, 50 - truncationNotes.length), ...truncationNotes].map(truncateVisibilityGap),
    execution: input.execution,
    reusedAssessmentId: null,
    primaryReview: scanReview(input.primary),
    specialistReview: input.specialist === null ? null : scanReview(input.specialist),
    artifacts: inspection.artifacts.slice(0, 500),
    findings: inspection.findings.slice(0, 200).map(({ path: _path, ...finding }) => ({ ...finding, evidence: sanitizeResultText(finding.evidence, 300, finding.category) })),
    confirmation: null,
  };
  const preReleaseNeedsSpecialist = input.specialist === null && specialistRequired(composed);
  const preReleaseAmbiguous = deterministicAmbiguity(composed);
  const completedReviews = input.primary.review.status === "completed" && (input.specialist === null || input.specialist.review.status === "completed");
  const finalCall = input.specialist !== null || !preReleaseNeedsSpecialist;
  const releasable = finalCall && completedReviews && composed.primaryReview.risk !== "high" && composed.specialistReview?.risk !== "high";
  let released = composed;
  if (releasable) {
    const { clean, dirty } = trustedCleanExecutions(inspection, new Set(input.executionItemSha256s));
    const cited = new Set<string>();
    for (const evidence of [input.primary, input.specialist]) {
      if (evidence === null) continue;
      for (const finding of evidence.findings) {
        if (seriousSeverities.has(finding.severity)) for (const id of finding.evidenceIds) cited.add(id);
      }
    }
    for (const finding of inspection.findings) {
      if (seriousSeverities.has(finding.severity)) cited.add(finding.path);
    }
    const malicious = input.primary.review.verdict === "malicious-suspected" || input.specialist?.review.verdict === "malicious-suspected";
    if (!malicious) {
      const copyPaths = new Map<string, Set<string>>();
      for (const artifact of composed.artifacts) {
        const paths = copyPaths.get(artifact.sha256);
        if (paths === undefined) copyPaths.set(artifact.sha256, new Set([artifact.path]));
        else paths.add(artifact.path);
      }
      const artifacts = composed.artifacts.map((artifact) => {
        if (artifact.state !== "quarantined" || artifact.analysis !== "pending" || !artifact.requestedExecution) return artifact;
        const executions = clean.get(artifact.sha256);
        if (executions === undefined || dirty.has(artifact.sha256)) return artifact;
        const citedExecution = [...executions].some((id) => cited.has(id));
        const citedCopy = [...(copyPaths.get(artifact.sha256) ?? [artifact.path])].some((path) => cited.has(path));
        if (citedExecution || citedCopy) return artifact;
        return { ...artifact, state: "released" as const, analysis: "detonation-clean" as const };
      });
      released = { ...composed, artifacts };
    }
  }
  const uncovered = resultProblems(released).length;
  const result: ScanResult = uncovered > 0 ? { ...released, disposition: "incomplete" } : released;
  return { result, report, needsSpecialist: preReleaseNeedsSpecialist, ambiguous: preReleaseAmbiguous, uncovered };
}
