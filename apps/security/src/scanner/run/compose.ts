// spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"; spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist"; spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets"; spec/security/admission.md, "Acquisition binds one shallow fetch of the exact commit"
import { sha256Of } from "@repo/platform/git/bytes";
import { type PrimaryOutcome, type SpecialistOutcome, matchCleared } from "../../../gen/security__admission.ts";
import { type Execution, type ScanResult, type ScanReview, gapReason, scanSchema, specialistRequired, visibleReasons } from "../../admission/result.ts";
import { type OutcomeReason, type ReasonCode, type ScanOutcome, outcomeKindOf, reasonCodes } from "../../admission/outcome.ts";
import { refusalInventory } from "../inspect/inspection.ts";
import { SCAN_SURFACES, SCAN_THREATS, type RepositoryInspection, sanitizeResultText } from "../inspect/model.ts";
import { type FindingImpact, SCAN_PROMPT_REVISION, SCAN_REVIEW_AREAS, type ScannerEvidence } from "../providers/review.ts";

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
    : evidence.review.verdict === "malicious-suspected" || evidence.findings.some((finding) => finding.severity === "critical" || finding.impact !== "product")
      ? "high"
      : evidence.coverage === null || SCAN_REVIEW_AREAS.some((area) => !covered(area)) || evidence.findings.some((finding) => finding.severity === "medium" || finding.severity === "high")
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
    outcome: { kind: "decide", reasons: [{ code: "unread-content", detail: truncateVisibilityGap(visibilityGaps[0] ?? input.reason) }, { code: "incomplete-review", detail: "No review started" }], notes: [] },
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

const impactReasons: Readonly<Record<Exclude<FindingImpact, "product">, ReasonCode>> = {
  "deliberate-harm": "suspected-malice",
  "contributor-harm": "contributor-harm",
  "runs-unverified": "unverified-execution",
  "bypasses-ai-safety": "safety-bypass",
  unsure: "unsure",
};
const reviewerNames = { opus: "Primary reviewer", astra: "Specialist reviewer" } as const;
const visibleDetails: Partial<Record<ReasonCode, string>> = {
  "suspected-malice": "A reviewer's verdict suspects malice",
  "incomplete-review": "A required review or check did not complete",
  "unread-content": "Content was not read completely",
};

/** @throws {never} */
function outcomeFor(result: ScanResult, inspection: RepositoryInspection, reviews: ReadonlyArray<ScannerEvidence>): ScanOutcome {
  const reasons: OutcomeReason[] = [];
  const add = (code: ReasonCode, detail: string) => reasons.push({ code, detail: sanitizeResultText(detail, 300, code) });
  let ordinary = 0;
  for (const evidence of reviews) {
    const name = reviewerNames[evidence.review.reviewer];
    for (const finding of evidence.findings) {
      const about = `${name}: ${finding.summary}`;
      if (finding.impact !== "product") add(impactReasons[finding.impact], about);
      if (finding.severity === "critical") add("critical-finding", about);
      if (finding.impact === "product" && finding.severity !== "critical") ordinary += 1;
    }
  }
  const [primary, specialist] = reviews.map((evidence) => new Map((evidence.matches ?? []).map((match) => [match.id, match])));
  for (const match of inspection.matches) {
    const answers = [primary?.get(match.id), specialist?.get(match.id)];
    if (matchCleared(answers[0]?.harmless === "yes", answers[1]?.harmless === "yes", match.template)) continue;
    const doubt = answers.find((answer) => answer !== undefined && answer.harmless !== "yes");
    add("uncleared-match", `${match.path}: ${match.summary}${doubt === undefined ? "" : ` (${doubt.reason})`}`);
  }
  for (const artifact of result.artifacts) if (artifact.state !== "released") add("unread-content", `Not read: ${artifact.path}`);
  for (const gap of result.visibilityGaps) {
    const code = gapReason(gap);
    if (code !== null) add(code, gap);
  }
  for (const code of visibleReasons(result)) if (!reasons.some((reason) => reason.code === code)) add(code, visibleDetails[code] ?? code);
  const unique = reasons.filter((reason, index) => reasons.findIndex((other) => other.code === reason.code && other.detail === reason.detail) === index);
  const grouped = reasonCodes.map((code) => unique.filter((reason) => reason.code === code));
  const shown = grouped.flatMap((group) => (group.length <= 5 ? group : [...group.slice(0, 4), { code: group[0]?.code ?? "unsure", detail: `${group.length - 4} more of the same kind are in the retained report` }]));
  const notes = [...(ordinary === 0 ? [] : [`${ordinary} ordinary ${ordinary === 1 ? "finding is" : "findings are"} recorded in the retained report`]), ...inspection.notes];
  return {
    kind: outcomeKindOf(shown.map((reason) => reason.code)),
    reasons: shown,
    notes: (notes.length <= 50 ? notes : [...notes.slice(0, 49), `${notes.length - 49} more notes are in the retained inventory`]).map((note) => sanitizeResultText(note, 300, "note")),
  };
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
  const truncationNotes = [
    ...(inspection.dependencyLocks.length > 200 ? ["More than 200 dependency locks"] : []),
    ...(inspection.findings.length > 200 ? ["More than 200 scan findings"] : []),
    ...(inspection.artifacts.length > 500 ? ["More than 500 scan artifacts"] : []),
  ];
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
    visibilityGaps: [...[...new Set([...inspection.visibilityGaps, ...input.primary.visibilityGaps, ...(input.specialist?.visibilityGaps ?? [])])].slice(0, 50 - truncationNotes.length), ...truncationNotes].map(truncateVisibilityGap),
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
  const blockingFinding = [input.primary, input.specialist].some((evidence) => evidence?.findings.some((finding) => finding.severity === "high" || finding.severity === "critical") === true);
  const releasable = finalCall && completedReviews && !blockingFinding && composed.primaryReview.risk !== "high" && composed.specialistReview?.risk !== "high";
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
  const outcome = outcomeFor(released, inspection, [input.primary, ...(input.specialist === null ? [] : [input.specialist])]);
  const uncovered = outcome.kind === "pass" ? 0 : outcome.reasons.length;
  const result: ScanResult = { ...released, disposition: uncovered > 0 ? "incomplete" : "clean", outcome };
  return { result, report, needsSpecialist: preReleaseNeedsSpecialist, ambiguous: preReleaseAmbiguous, uncovered };
}
