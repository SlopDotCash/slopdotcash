// spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback"
import { createHash } from "node:crypto";

export interface ArchiveWinner {
  readonly key: string;
  readonly revisionId: string;
}

export interface ArchivedOrdinarySource {
  readonly id: string;
  readonly number: number;
  readonly headSha: string;
  readonly mergedAt: string;
  readonly acceptedSha: string;
  readonly winners: readonly ArchiveWinner[];
}

export interface ArchivedOrdinarySummary {
  readonly evidenceSha256: string;
  readonly sources: readonly ArchivedOrdinarySource[];
}

const cutKeys = [
  "projectId", "sourceRepositoryNodeId", "sourceFrom", "sourceThrough", "sourceDigest", "sourceCount",
  "expectedPointsDigest", "baselineRevisionCount", "registryRevision", "registryManifestSha256",
  "enforcementGeneration", "jointThrough", "legacyThrough", "receiptDigest", "sourceCommit",
] as const;

type CutKey = typeof cutKeys[number];
export type ArchivedOrdinaryCut = Readonly<Record<CutKey, string | number>>;

export interface ArchivedOrdinaryOrigin {
  readonly id: string;
  readonly actorId: string;
  readonly eventNodeId: string;
  readonly eventSha256: string;
  readonly nativeProofSha256: string;
  readonly acceptedDeltaSha256: string;
  readonly submitted: readonly string[];
}

export interface ArchivedOrdinaryProof {
  readonly scope: ArchivedOrdinaryCut;
  readonly nativeEvidenceSha256: string;
  readonly nativeEvidence: readonly ArchivedOrdinaryOrigin[];
  readonly sources: readonly ArchivedOrdinarySource[];
}

const objectId = /^[a-f0-9]{40}$/u;
const digest = /^[a-f0-9]{64}$/u;
const sourceId = /^PR_[A-Za-z0-9_=+/-]{1,250}$/u;
const timestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u;
const windows = { from: "2026-09-27T00:00:00.000Z", through: "2026-11-01T00:00:00.000Z" };
const maximumSources = 16;
const maximumWinners = 32;
const maximumSummaryBytes = 4 * 1024;

function fields(input: unknown, expected: string): input is Readonly<Record<string, unknown>> {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Object.keys(input).sort().join(",") === expected;
}

function validText(input: unknown, pattern: RegExp): input is string {
  return typeof input === "string" && pattern.test(input);
}

function validNumber(input: unknown): input is number {
  return typeof input === "number" && Number.isSafeInteger(input) && input > 0;
}

function winner(input: unknown): input is ArchiveWinner {
  return fields(input, "key,revisionId") && validText(input.key, digest) && validText(input.revisionId, digest);
}

function archiveSource(input: unknown): input is ArchivedOrdinarySource {
  return fields(input, "acceptedSha,headSha,id,mergedAt,number,winners") &&
    validText(input.id, sourceId) && validNumber(input.number) && validText(input.headSha, objectId) &&
    validText(input.acceptedSha, objectId) && input.headSha !== input.acceptedSha &&
    validText(input.mergedAt, timestamp) && input.mergedAt >= windows.from && input.mergedAt < windows.through &&
    Array.isArray(input.winners) && input.winners.length > 0 && input.winners.length <= maximumWinners &&
    input.winners.every(winner) && input.winners.every((row: ArchiveWinner, index: number, all: ArchiveWinner[]) =>
      index === 0 || (all[index - 1]?.key ?? "") < row.key);
}

function archiveSources(input: unknown): input is ReadonlyArray<ArchivedOrdinarySource> {
  if (!Array.isArray(input) || input.length < 1 || input.length > maximumSources || !input.every(archiveSource)) return false;
  return new Set(input.map(({ id }) => id)).size === input.length &&
    new Set(input.map(({ acceptedSha }) => acceptedSha)).size === input.length &&
    input.every(({ number }, index) => index === 0 || (input[index - 1]?.number ?? 0) < number) &&
    new Set(input.flatMap(({ winners }) => winners.map(({ key }) => key))).size === input.reduce((sum, row) => sum + row.winners.length, 0);
}


function archiveOrigin(input: unknown): input is ArchivedOrdinaryOrigin {
  return fields(input, "acceptedDeltaSha256,actorId,eventNodeId,eventSha256,id,nativeProofSha256,submitted") &&
    validText(input.id, sourceId) && validText(input.actorId, /^[A-Za-z0-9_=+/-]{1,256}$/u) &&
    validText(input.eventNodeId, /^[A-Za-z0-9_=+/-]{1,256}$/u) &&
    [input.eventSha256, input.nativeProofSha256, input.acceptedDeltaSha256].every((value) => validText(value, digest)) &&
    Array.isArray(input.submitted) && input.submitted.length > 0 && input.submitted.length <= 100 &&
    input.submitted.every((sha) => validText(sha, objectId)) && new Set(input.submitted).size === input.submitted.length;
}

function canonicalEvidence(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalEvidence).join(",")}]`;
  if (typeof value === "object" && value !== null) return `{${Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)).map(([key, entry]) => `${JSON.stringify(key)}:${canonicalEvidence(entry)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

export function archivedOrdinaryNativeDigest(nativeEvidence: readonly ArchivedOrdinaryOrigin[]): string {
  return createHash("sha256").update(canonicalEvidence(nativeEvidence)).digest("hex");
}

export function isArchivedOrdinarySummary(input: unknown): input is ArchivedOrdinarySummary {
  return fields(input, "evidenceSha256,sources") && validText(input.evidenceSha256, digest) && archiveSources(input.sources) &&
    Buffer.byteLength(JSON.stringify(input), "utf8") <= maximumSummaryBytes;
}

export function archiveOrdinaryCut(report: ArchivedOrdinaryCut): ArchivedOrdinaryCut {
  return Object.fromEntries(cutKeys.map((key) => [key, report[key]])) as ArchivedOrdinaryCut;
}

export function archiveOrdinarySummary(proof: ArchivedOrdinaryProof): ArchivedOrdinarySummary {
  const evidenceSha256 = createHash("sha256").update(JSON.stringify(proof)).digest("hex");
  return { evidenceSha256, sources: proof.sources };
}

export function matchesArchivedOrdinaryProof(input: unknown, summary: ArchivedOrdinarySummary, report: ArchivedOrdinaryCut): boolean {
  if (!fields(input, "nativeEvidence,nativeEvidenceSha256,scope,sources") || !fields(input.scope, [...cutKeys].sort().join(",")) ||
    !validText(input.nativeEvidenceSha256, digest) || !archiveSources(input.sources) ||
    !Array.isArray(input.nativeEvidence) || input.nativeEvidence.length !== input.sources.length || !input.nativeEvidence.every(archiveOrigin) ||
    report.projectId !== "slopdotcash" || report.sourceRepositoryNodeId !== "R_kgDOTqq9PQ" ||
    report.sourceFrom !== windows.from || report.sourceThrough !== windows.through) return false;
  const sources = input.sources;
  if (!input.nativeEvidence.every((row, index) => row.id === sources[index]?.id && row.submitted.includes(sources[index]?.headSha ?? "")) ||
    archivedOrdinaryNativeDigest(input.nativeEvidence) !== input.nativeEvidenceSha256) return false;
  const cut = input.scope;
  if (!cutKeys.every((key) => cut[key] === report[key])) return false;
  const rebuilt = archiveOrdinarySummary(input as unknown as ArchivedOrdinaryProof);
  return rebuilt.evidenceSha256 === summary.evidenceSha256 && JSON.stringify(rebuilt.sources) === JSON.stringify(summary.sources);
}
