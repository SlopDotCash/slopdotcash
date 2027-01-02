#!/usr/bin/env node
/**
 * Builds a stable, read-only inventory of the skill project's open issues and
 * pull requests for contribution selection. REST pagination stays behind one GET-only
 * adapter; GraphQL uses explicit read-only queries over GitHub's POST endpoint.
 * A user-private process lease serializes complete discovery across skill copies.
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { platform, userInfo } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { authorizeSkill } from "./run-receipt.mjs";

export const REQUIRED_EVIDENCE_ROWS = [
  "before-screenshots",
  "after-screenshots",
  "walkthrough-video",
  "backend-logs",
  "frontend-logs",
  "llm-trajectory",
  "domain-artifacts",
];
export const CLAIM_RECENCY_DAYS = 7;
export const MISSION_READY_LABEL = "mission-ready";
/**
 * The standard label a project's maintainers put on the issues they most want
 * done (slop.cash PRD section 5). The same name on every project.
 */
export const WANTED_LABEL = "slop-wanted";
export const MAX_OPEN_ITEMS = 10_000;
const AUTHOR_OPEN_LIMIT = 50;
// The repository-size bound protects discovery. This smaller work-epoch bound
// is the liveness contract: one run has a finite frozen PR frontier and may
// advance after that frontier is dispositioned even while new PRs arrive.
export const MAX_REVIEW_EPOCH_CANDIDATES = 20;
export const REVIEW_EPOCH_SCHEMA_VERSION = 1;
export const MAX_REVIEW_EPOCH_FILE_BYTES = 262_144;
export const MAX_API_READS = 16;
export const MAX_ACTIVITY_CONNECTION_ITEMS = 1_000;
// Large repositories can legitimately exceed Node's 64 MiB spawnSync default
// after gh concatenates bounded pages. Keep one explicit ceiling high enough
// for the 10,000-item inventory while still failing closed on runaway output.
export const MAX_GH_REPORT_BYTES = 256 * 1024 * 1024;
export const MIN_GRAPHQL_ACTIVITY_POINTS = 1_000;
export const MIN_REST_ACTIVITY_REQUESTS = 100;
export const MIN_SEARCH_ACTIVITY_REQUESTS = 2;
export const MAX_LIVE_INVENTORY_ATTEMPTS = 2;

export class LiveInventoryChangedError extends Error {
  constructor(
    message = "batched activity does not exactly match the live open-item inventory",
    options,
  ) {
    super(message, options);
    this.name = "LiveInventoryChangedError";
  }
}

const LIVE_REPORT_LOCK_DIRECTORY = "slop-live-report-locks-v2";
const LIVE_REPORT_LOCK_OWNER_FILE = "owner.json";
const LIVE_REPORT_LOCK_COMMAND_DIRECTORY = "commands";
const LIVE_REPORT_LOCKED_GH_ARGUMENT = "--slop-internal-locked-gh-v1";
const LIVE_REPORT_PROCESS_IDENTITY_RE = /^[a-f0-9]{64}$/u;
const LIVE_REPORT_TOKEN_RE = /^[a-f0-9]{32}$/u;

const REPOSITORY_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PLACEHOLDER_RE =
  /^(?:n\/?a|none|unknown|unspecified|tbd|todo|null|model|provider|<[^>]+>|\[[^\]]+\])$/i;
const GENERIC_PROVIDER_IDS = new Set([
  "ai",
  "model",
  "n-a",
  "n.a",
  "na",
  "none",
  "provider",
]);
const GENERIC_MODEL_IDS = new Set([
  "ai",
  "claude",
  "gemini",
  "gpt",
  "llama",
  "model",
  "na",
  "none",
]);
const ISSUE_CLAIM_RE = /^CLAIMING:\s*\S/i;
const REVIEW_CLAIM_RE = /^CLAIMING\s+REVIEW:\s*\S/i;
const CONTRIBUTION_CLAIM_RE = /^CLAIMING(?:\s+REVIEW|\s+LEVER)?:\s*\S/i;
const AI_PROVENANCE_DECLARATION_RE =
  /^(?:AI provider\/model\s*:|AI assistance\s*:\s*yes\b|Models?(?:\s+used)?\s*:|Model\(s\)\s+used\s*:|Client\s*\/\s*agent tooling\s*:|Contribution skill revision\s*:)/i;
const AI_PROVENANCE_MARKER_LINE_RE =
  /^<!--\s*(?:(?:elizaos-contribution|eliza-computer)-attribution:v1|slop-contribution-attribution:v1)\b[^\r\n]*-->\s*$/i;
const HUMAN_ONLY_CLAIM_FOOTER_RE =
  /(?:^|\r?\n)\s*AI assistance:\s*no\s*[-\u2013\u2014]\s*human-only claim\s*\r?\n\s*Attribution status:\s*self-reported\s*$/i;
const HUMAN_ONLY_PR_RE =
  /^(?:[-*]\s*)?AI assistance:\s*`?no\s*[-\u2013\u2014]\s*human-only contribution`?\s*$/i;
const ISSUE_CLAIM_LABEL_RE =
  /^(?:(?:claimed|in[- ]progress|working)(?:\s*:\s*[a-z0-9][a-z0-9._/-]*)?|status:\s*(?:claimed|in[- ]progress))$/i;
const REVIEW_CLAIM_LABEL_RE =
  /^(?:(?:review[- ]claimed|review[- ]in[- ]progress)(?:\s*:\s*[a-z0-9][a-z0-9._/-]*)?|review:\s*claimed)$/i;
const BLOCKED_LABEL_RE =
  /^(?:blocked|do[- ]not[- ]merge|human[- ]only|needs[- ]human(?:[- ](?:input|review|verify|verification))?|needs[- ]shaw|status\s*[:/]\s*(?:blocked|proposal|human[- ]only|needs[- ]human(?:[- ](?:input|review|verify|verification))?|needs[- ]shaw))$/i;
const SENSITIVE_LABEL_RE =
  /(?:^|[-_ ])(?:security|vulnerability|credential[-_ ]?leak|secret[-_ ]?leak|cve)(?:$|[-_ ])/i;
const EPIC_TITLE_RE = /^\s*(?:\[[^\]]*\bepic\b[^\]]*\]|epic\s*:)/i;
const EPIC_LABEL_RE = /^epic(?:\s+\d+)?$/i;
const DEFAULT_CONTRIBUTOR_READY_LABELS = [
  MISSION_READY_LABEL,
  WANTED_LABEL,
  "bug-confirmed",
  "demo-blocker",
  "good first issue",
  "help wanted",
  "launch-qa",
  "needs-review",
  "needs testing",
  "p0",
  "p1",
  "p2",
  "priority: high",
  "triage-reviewed",
];
const TRUSTED_CLAIM_ASSOCIATIONS = new Set(["COLLABORATOR", "MEMBER", "OWNER"]);
const EVIDENCE_MARKER_RE = /<!--\s*evidence-row:([a-z0-9-]+)\s*-->/gi;
const NA_WITH_REASON_RE =
  /\bN\/?A\b\s*[-:\u2013\u2014]\s*(?!<[^>]+>)(?!\[[^\]]+\])([^\r\n]+)/i;
const CLAIM_WINDOW_MS = CLAIM_RECENCY_DAYS * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const FULL_COMMIT_RE = /^[a-f0-9]{40}$/i;
const CLOSING_REFERENCE_RE =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:https?:\/\/(?:www\.)?github\.com\/(?<urlOwner>[A-Za-z0-9_.-]+)\/(?<urlName>[A-Za-z0-9_.-]+)\/issues\/(?<urlNumber>[1-9]\d*)|(?:(?<owner>[A-Za-z0-9_.-]+)\/(?<name>[A-Za-z0-9_.-]+))?#(?<number>[1-9]\d*))\b/gi;
const DOMAIN_ARTIFACT_HOSTS = new Set([
  "arbiscan.io",
  "basescan.org",
  "etherscan.io",
  "polygonscan.com",
  "sepolia.etherscan.io",
  "solscan.io",
]);

function asRecord(value, context) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${context} must be a JSON object`);
  }
  return value;
}

function asArrayField(record, field, context) {
  if (!Array.isArray(record[field])) {
    throw new TypeError(`${context}.${field} must be an array`);
  }
  return record[field];
}

function asNumberField(record, field, context) {
  if (!Number.isInteger(record[field])) {
    throw new TypeError(`${context}.${field} must be an integer`);
  }
  return record[field];
}

function asStringField(record, field, context) {
  if (typeof record[field] !== "string") {
    throw new TypeError(`${context}.${field} must be a string`);
  }
  return record[field];
}

function nullableText(value, context) {
  if (value === null) return "";
  if (typeof value !== "string") {
    throw new TypeError(`${context} must be a string or null`);
  }
  return value;
}

function isoTime(value, context) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${context} must be an ISO timestamp`);
  }
  return value;
}

function optionalIsoTime(value, context) {
  if (value === null) return null;
  return isoTime(value, context);
}

function nowTime(value) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new TypeError("Report time must be a valid Date");
  }
  return value.getTime();
}

function isRecent(timestamp, referenceTime) {
  const time = Date.parse(timestamp);
  return (
    time >= referenceTime - CLAIM_WINDOW_MS &&
    time <= referenceTime + CLOCK_SKEW_MS
  );
}

function declarationLineRecords(source, keepLeadingCode = false) {
  const text = nullableText(source, "declaration source");
  const records = [];
  let fence = null;
  let offset = 0;
  while (offset <= text.length) {
    const newline = text.indexOf("\n", offset);
    const physicalEnd = newline === -1 ? text.length : newline;
    const raw = text.slice(offset, physicalEnd);
    const sourceLine = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const fenceMatch = sourceLine.match(
      /^\s{0,3}(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/,
    );
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (fence === null) {
        fence = { character: marker[0], length: marker.length };
      } else if (
        marker[0] === fence.character &&
        marker.length >= fence.length &&
        fenceMatch[2].trim().length === 0
      ) {
        fence = null;
      }
      if (newline === -1) break;
      offset = newline + 1;
      continue;
    }
    if (
      fence !== null ||
      /^\s{0,3}>/.test(sourceLine) ||
      /^(?:\t| {4})/.test(sourceLine)
    ) {
      if (newline === -1) break;
      offset = newline + 1;
      continue;
    }
    const line = sourceLine
      .trim()
      .replace(/^(?:[-*+]|\d+[.)])\s+/, "")
      .replaceAll("**", "")
      .replaceAll("__", "");
    if (keepLeadingCode || !line.startsWith("`")) {
      records.push({
        end: offset + sourceLine.length,
        normalized: line,
        start: offset,
      });
    }
    if (newline === -1) break;
    offset = newline + 1;
  }
  return records;
}

function declarationLines(source, keepLeadingCode = false) {
  return declarationLineRecords(source, keepLeadingCode).map(
    (record) => record.normalized,
  );
}

function hasClaimSignal(source, pattern) {
  return declarationLines(source).some((line) => pattern.test(line));
}

function hasHumanOnlyClaimFooter(source) {
  const text = nullableText(source, "claim footer");
  const records = declarationLineRecords(text).filter(
    (record) => record.normalized.length > 0,
  );
  const terminal = records.at(-1);
  return (
    terminal !== undefined &&
    HUMAN_ONLY_CLAIM_FOOTER_RE.test(
      records
        .slice(-2)
        .map((record) => record.normalized)
        .join("\n"),
    ) &&
    text.slice(terminal.end).trim().length === 0
  );
}

function hasHumanOnlyPullRequestDeclaration(source) {
  return declarationLines(source).some((line) => HUMAN_ONLY_PR_RE.test(line));
}

function identifierKey(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isGenericProvider(value) {
  return GENERIC_PROVIDER_IDS.has(identifierKey(value));
}

function isGenericModel(value) {
  const segments = value.split("/");
  return (
    GENERIC_MODEL_IDS.has(identifierKey(value)) ||
    GENERIC_MODEL_IDS.has(identifierKey(segments.at(-1) ?? ""))
  );
}

function hasAiProvenanceSignal(source) {
  return declarationLines(source).some(
    (line) =>
      AI_PROVENANCE_DECLARATION_RE.test(line) ||
      AI_PROVENANCE_MARKER_LINE_RE.test(line),
  );
}

function accountLogin(account) {
  if (account === null) return "ghost";
  const record = asRecord(account, "account");
  return asStringField(record, "login", "account");
}

function accountId(account) {
  if (account === null) return null;
  const id = asRecord(account, "account").id;
  if (
    (Number.isInteger(id) && id > 0) ||
    (typeof id === "string" && id.length > 0 && id.length <= 200)
  ) {
    return id;
  }
  throw new TypeError("account.id must be a positive integer or opaque id");
}

function labelNames(item, context) {
  return asArrayField(item, "labels", context).map((value, index) => {
    if (typeof value === "string") return value.trim();
    return asStringField(
      asRecord(value, `${context}.labels[${index}]`),
      "name",
      `${context}.labels[${index}]`,
    ).trim();
  });
}

function eligibleIssueLabels(value, context) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) {
    throw new TypeError(`${context} must be a non-empty array of labels`);
  }
  const labels = value.map((label, index) => {
    if (typeof label !== "string") {
      throw new TypeError(`${context}[${index}] must be a string`);
    }
    const normalized = label.trim().toLowerCase();
    if (normalized.length === 0 || normalized.length > 50) {
      throw new TypeError(`${context}[${index}] must be a bounded label`);
    }
    return normalized;
  });
  if (new Set(labels).size !== labels.length) {
    throw new TypeError(`${context} must not contain duplicate labels`);
  }
  return labels;
}

/** Loads the project-owned discovery policy next to the installed skill. */
export function readProjectSelectionPolicy(scriptUrl = import.meta.url) {
  const projectPath = join(
    dirname(dirname(fileURLToPath(scriptUrl))),
    "project.json",
  );
  let project;
  try {
    project = JSON.parse(readFileSync(projectPath, "utf8"));
  } catch (cause) {
    throw new Error(
      `Cannot read contributor selection policy: ${projectPath}`,
      {
        cause,
      },
    );
  }
  const record = asRecord(project, "skill project");
  const repositoryId = asStringField(record, "repositoryId", "skill project");
  if (!REPOSITORY_RE.test(repositoryId)) {
    throw new TypeError(
      "skill project.repositoryId must use the owner/name form",
    );
  }
  if (record.selection === undefined) {
    return {
      repositoryId,
      eligibleIssueLabels: [...DEFAULT_CONTRIBUTOR_READY_LABELS],
    };
  }
  const selection = asRecord(record.selection, "skill project.selection");
  return {
    repositoryId,
    eligibleIssueLabels: eligibleIssueLabels(
      selection.eligibleIssueLabels,
      "skill project.selection.eligibleIssueLabels",
    ),
  };
}

function isWantedLabel(label) {
  return label.trim().toLowerCase() === WANTED_LABEL;
}

function compareByNumber(left, right) {
  return left.number - right.number;
}

function reviewEpochCandidate(
  value,
  index,
  context = "review epoch candidate",
) {
  const record = asRecord(value, `${context}[${index}]`);
  const number = asNumberField(record, "number", `${context}[${index}]`);
  if (number < 1) {
    throw new TypeError(`${context}[${index}].number must be positive`);
  }
  const headSha = asStringField(
    record,
    "headSha",
    `${context}[${index}]`,
  ).toLowerCase();
  if (!FULL_COMMIT_RE.test(headSha)) {
    throw new TypeError(
      `${context}[${index}].headSha must be a full commit SHA`,
    );
  }
  const updatedAt = isoTime(record.updatedAt, `${context}[${index}].updatedAt`);
  return { number, headSha, updatedAt };
}

function reviewEpochIdentity(value, context = "review epoch candidate") {
  const record = asRecord(value, context);
  const number = asNumberField(record, "number", context);
  if (number < 1) {
    throw new TypeError(`${context}.number must be positive`);
  }
  const headSha = asStringField(record, "headSha", context).toLowerCase();
  if (!FULL_COMMIT_RE.test(headSha)) {
    throw new TypeError(`${context}.headSha must be a full commit SHA`);
  }
  return { number, headSha };
}

/**
 * Freezes a deterministic, bounded PR review frontier. Candidates updated
 * after the cutoff are explicitly deferred, as are candidates beyond the
 * finite epoch count; both are eligible for a later epoch and never vanish
 * from diagnostics.
 */
export function createReviewEpoch(
  candidates,
  cutoff,
  maxCandidates = MAX_REVIEW_EPOCH_CANDIDATES,
) {
  if (!Array.isArray(candidates)) {
    throw new TypeError("review epoch candidates must be an array");
  }
  const cutoffTime = Date.parse(isoTime(cutoff, "review epoch cutoff"));
  if (
    !Number.isInteger(maxCandidates) ||
    maxCandidates < 1 ||
    maxCandidates > MAX_REVIEW_EPOCH_CANDIDATES
  ) {
    throw new TypeError(
      `review epoch maxCandidates must be an integer from 1 to ${MAX_REVIEW_EPOCH_CANDIDATES}`,
    );
  }
  const normalized = candidates
    .map((value, index) => reviewEpochCandidate(value, index))
    .sort(compareByNumber);
  const seen = new Set();
  for (const candidate of normalized) {
    if (seen.has(candidate.number)) {
      throw new TypeError(
        `duplicate review epoch candidate #${candidate.number}`,
      );
    }
    seen.add(candidate.number);
  }
  const frozen = normalized.filter(
    (candidate) => Date.parse(candidate.updatedAt) <= cutoffTime,
  );
  const arrivals = normalized
    .filter((candidate) => Date.parse(candidate.updatedAt) > cutoffTime)
    .map((candidate) => ({ ...candidate, deferredReason: "after-cutoff" }));
  const selected = frozen.slice(0, maxCandidates);
  const overLimit = frozen
    .slice(maxCandidates)
    .map((candidate) => ({ ...candidate, deferredReason: "epoch-limit" }));
  return {
    schemaVersion: REVIEW_EPOCH_SCHEMA_VERSION,
    cutoff,
    maxCandidates,
    candidateCount: normalized.length,
    candidates: selected,
    deferred: [...overLimit, ...arrivals].sort(compareByNumber),
    completion: {
      requiredCandidateCount: selected.length,
      allowsNextTier: false,
      maxNextTierOutcomes: 0,
    },
  };
}

const REVIEW_EPOCH_DISPOSITIONS = new Set([
  "merge",
  "fix",
  "close",
  "stale-head",
]);

/** Returns the lower-tier permit only after every frozen candidate is closed. */
export function completeReviewEpoch(epoch, dispositions) {
  const record = asRecord(epoch, "review epoch");
  const schemaVersion = asNumberField(record, "schemaVersion", "review epoch");
  if (schemaVersion !== REVIEW_EPOCH_SCHEMA_VERSION) {
    throw new TypeError(
      `review epoch.schemaVersion must be ${REVIEW_EPOCH_SCHEMA_VERSION}`,
    );
  }
  const cutoff = isoTime(record.cutoff, "review epoch.cutoff");
  const candidates = asArrayField(record, "candidates", "review epoch").map(
    (candidate, index) =>
      reviewEpochIdentity(candidate, `review epoch.candidates[${index}]`),
  );
  if (!Array.isArray(dispositions)) {
    throw new TypeError("review epoch dispositions must be an array");
  }
  const expected = new Map(
    candidates.map((candidate) => [candidate.number, candidate]),
  );
  if (expected.size !== candidates.length) {
    throw new TypeError("review epoch contains duplicate candidates");
  }
  const completed = new Set();
  const normalizedDispositions = new Map();
  for (const [index, value] of dispositions.entries()) {
    const context = `review epoch dispositions[${index}]`;
    const disposition = asRecord(value, context);
    const number = asNumberField(disposition, "number", context);
    const candidate = expected.get(number);
    if (!candidate) {
      throw new TypeError(`${context} names non-epoch candidate #${number}`);
    }
    if (completed.has(number)) {
      throw new TypeError(`duplicate review epoch disposition for #${number}`);
    }
    const expectedHeadSha = asStringField(
      disposition,
      "expectedHeadSha",
      context,
    ).toLowerCase();
    if (expectedHeadSha !== candidate.headSha) {
      throw new TypeError(
        `${context} does not bind the frozen head for #${number}`,
      );
    }
    const status = asStringField(disposition, "status", context);
    if (!REVIEW_EPOCH_DISPOSITIONS.has(status)) {
      throw new TypeError(`${context}.status is not a terminal disposition`);
    }
    const normalizedDisposition = {
      number,
      expectedHeadSha,
      status,
    };
    if (status === "stale-head") {
      const currentHeadSha = asStringField(
        disposition,
        "currentHeadSha",
        context,
      ).toLowerCase();
      if (
        !FULL_COMMIT_RE.test(currentHeadSha) ||
        currentHeadSha === candidate.headSha
      ) {
        throw new TypeError(
          `${context}.currentHeadSha must be a different full commit SHA`,
        );
      }
      normalizedDisposition.currentHeadSha = currentHeadSha;
    } else {
      const recommendationUrl = asStringField(
        disposition,
        "recommendationUrl",
        context,
      );
      let parsedRecommendationUrl;
      try {
        parsedRecommendationUrl = new URL(recommendationUrl);
      } catch (cause) {
        throw new TypeError(`${context}.recommendationUrl must be a URL`, {
          cause,
        });
      }
      const pathParts = parsedRecommendationUrl.pathname
        .split("/")
        .filter(Boolean);
      if (
        parsedRecommendationUrl.protocol !== "https:" ||
        parsedRecommendationUrl.hostname !== "github.com" ||
        parsedRecommendationUrl.username !== "" ||
        parsedRecommendationUrl.password !== "" ||
        pathParts.length < 4 ||
        pathParts[2] !== "pull" ||
        Number(pathParts[3]) !== number ||
        recommendationUrl.length > 2_048
      ) {
        throw new TypeError(
          `${context}.recommendationUrl must be a bounded public GitHub HTTPS URL`,
        );
      }
      normalizedDisposition.recommendationUrl =
        parsedRecommendationUrl.toString();
    }
    completed.add(number);
    normalizedDispositions.set(number, normalizedDisposition);
  }
  const remainingCandidates = candidates
    .filter((candidate) => !completed.has(candidate.number))
    .map((candidate) => candidate.number);
  const complete = remainingCandidates.length === 0;
  return {
    schemaVersion: REVIEW_EPOCH_SCHEMA_VERSION,
    cutoff,
    complete,
    dispositionCount: completed.size,
    requiredCandidateCount: candidates.length,
    remainingCandidates,
    dispositions: candidates.flatMap((candidate) => {
      const disposition = normalizedDispositions.get(candidate.number);
      return disposition ? [disposition] : [];
    }),
    allowsNextTier: complete,
    ...(complete
      ? { nextTier: "next-eligible-lower-tier", maxNextTierOutcomes: 1 }
      : { maxNextTierOutcomes: 0 }),
  };
}

function readBoundedJsonFile(path, context) {
  if (typeof path !== "string" || path.trim() === "") {
    throw new TypeError(`${context} path must be a non-empty string`);
  }
  const statistics = statSync(path);
  if (!statistics.isFile()) {
    throw new TypeError(`${context} must be a regular file`);
  }
  if (statistics.size > MAX_REVIEW_EPOCH_FILE_BYTES) {
    throw new RangeError(
      `${context} exceeds ${MAX_REVIEW_EPOCH_FILE_BYTES} bytes`,
    );
  }
  const contents = readFileSync(path);
  if (contents.byteLength > MAX_REVIEW_EPOCH_FILE_BYTES) {
    throw new RangeError(
      `${context} exceeds ${MAX_REVIEW_EPOCH_FILE_BYTES} bytes`,
    );
  }
  try {
    return JSON.parse(contents.toString("utf8"));
  } catch (cause) {
    throw new SyntaxError(`${context} must contain valid JSON`, { cause });
  }
}

function reviewEpochFromFile(path) {
  const value = asRecord(
    readBoundedJsonFile(path, "review epoch input"),
    "review epoch input",
  );
  if (value.selection === undefined) return value;
  const selection = asRecord(value.selection, "review epoch input.selection");
  return asRecord(
    selection.reviewEpoch,
    "review epoch input.selection.reviewEpoch",
  );
}

/**
 * Publication boundary for an epoch candidate. A changed head is stale and
 * must be deferred; only an exact byte-for-byte head match is publishable.
 */
export function recheckReviewEpochCandidate(candidate, currentHeadSha) {
  const normalized = reviewEpochIdentity(candidate);
  if (
    typeof currentHeadSha !== "string" ||
    !FULL_COMMIT_RE.test(currentHeadSha)
  ) {
    throw new TypeError("currentHeadSha must be a full commit SHA");
  }
  const current = currentHeadSha.toLowerCase();
  if (current === normalized.headSha) {
    return { number: normalized.number, status: "current", publishable: true };
  }
  return {
    number: normalized.number,
    status: "stale",
    publishable: false,
    currentHeadSha: current,
    deferredReason: "head-changed",
  };
}

function compareComment(left, right) {
  return left.id - right.id || left.url.localeCompare(right.url);
}

function withoutCodeSpans(line) {
  let out = "";
  for (let i = 0; i < line.length; i++) {
    if (line[i] !== "`") { out += line[i]; continue; }
    let slashes = 0;
    while (line[i - slashes - 1] === "\\") slashes++;
    let end = i;
    while (line[end] === "`") end++;
    const ticks = line.slice(i, end);
    if (slashes % 2 === 1) { out += ticks; i = end - 1; continue; }
    let close = -1;
    for (let j = end; j < line.length; j++) {
      if (line[j] !== "`") continue;
      let runEnd = j;
      while (line[runEnd] === "`") runEnd++;
      if (runEnd - j === ticks.length) { close = runEnd; break; }
      j = runEnd - 1;
    }
    if (close === -1) { out += ticks; i = end - 1; continue; }
    out += "\u0000";
    i = close - 1;
  }
  return out;
}

/** Returns same-repository issues an open PR body explicitly closes. */
export function closingIssueNumbers(body, repo) {
  const text = nullableText(body, "pull request body").replace(
    /<!--[\s\S]*?-->/g,
    "",
  );
  if (!REPOSITORY_RE.test(repo)) {
    throw new TypeError("Repository must use the owner/name form");
  }
  const numbers = new Set();
  const proseLines = withoutCodeSpans(
    declarationLines(text, true).join("\n"),
  ).split("\n");
  for (const prose of proseLines) {
    for (const match of prose.matchAll(CLOSING_REFERENCE_RE)) {
      const owner = match.groups?.owner ?? match.groups?.urlOwner;
      const name = match.groups?.name ?? match.groups?.urlName;
      const number = match.groups?.number ?? match.groups?.urlNumber;
      if (
        owner !== undefined &&
        name !== undefined &&
        `${owner}/${name}`.toLowerCase() !== repo.toLowerCase()
      ) {
        continue;
      }
      numbers.add(Number(number));
    }
  }
  return [...numbers].sort((left, right) => left - right);
}

export function parsePaginatedJson(output, endpoint = "GitHub endpoint") {
  if (typeof output !== "string") {
    throw new TypeError(`gh api did not return text output for ${endpoint}`);
  }
  const records = [];
  const lines = output.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (line.trim().length === 0) continue;
    try {
      records.push(JSON.parse(line));
    } catch (error) {
      const detail = error instanceof Error ? `: ${error.message}` : "";
      throw new SyntaxError(
        `gh api returned malformed JSON for ${endpoint} at output line ${index + 1}${detail}`,
      );
    }
  }
  return records;
}

/**
 * @param {string} endpoint
 * @param {(command: string, args: string[], options: import("node:child_process").SpawnSyncOptionsWithStringEncoding) => { error?: Error; status: number | null; stderr: string; stdout: string }} spawn
 */
export function readGhPages(endpoint, spawn = spawnSync) {
  if (typeof endpoint !== "string" || endpoint.length === 0) {
    throw new TypeError("GitHub endpoint must be a non-empty string");
  }
  // `--jq .[]` emits one compact JSON record per line across every page and is
  // available in gh 2.45, which Ubuntu 24.04 packages. The newer `--slurp`
  // flag first shipped in gh 2.48, so it fails before the first inventory read
  // on that CLI. This preserves complete, ordered pagination and stays GET-only.
  const args = [
    "api",
    "--method",
    "GET",
    "--paginate",
    "--jq",
    ".[]",
    endpoint,
  ];
  const result = spawn("gh", args, {
    encoding: "utf8",
    maxBuffer: MAX_GH_REPORT_BYTES,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      typeof result.stderr === "string" && result.stderr.trim().length > 0
        ? `: ${result.stderr.trim()}`
        : "";
    throw new Error(`gh api failed for ${endpoint}${detail}`);
  }
  if (typeof result.stdout !== "string") {
    throw new TypeError("gh api did not return text output");
  }
  return parsePaginatedJson(result.stdout, endpoint);
}

/** Performs the single live GET used as the pre-publication head guard. */
export function readLivePullHead(repo, number, spawn = spawnSync) {
  if (!REPOSITORY_RE.test(repo)) {
    throw new TypeError("Repository must use the owner/name form");
  }
  if (!Number.isInteger(number) || number < 1) {
    throw new TypeError("pull request number must be a positive integer");
  }
  const endpoint = `repos/${repo}/pulls/${number}`;
  const result = spawn(
    "gh",
    [
      "api",
      "--method",
      "GET",
      "--jq",
      "{number: .number, headSha: .head.sha, updatedAt: .updated_at}",
      endpoint,
    ],
    {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      typeof result.stderr === "string" && result.stderr.trim().length > 0
        ? `: ${result.stderr.trim()}`
        : "";
    throw new Error(`gh api failed for ${endpoint}${detail}`);
  }
  let value;
  try {
    value = JSON.parse(result.stdout);
  } catch (cause) {
    throw new SyntaxError(`gh api returned malformed JSON for ${endpoint}`, {
      cause,
    });
  }
  const record = asRecord(value, `live pull request #${number}`);
  const liveNumber = asNumberField(
    record,
    "number",
    `live pull request #${number}`,
  );
  if (liveNumber !== number) {
    throw new TypeError(`live pull request number changed from #${number}`);
  }
  const headSha = asStringField(
    record,
    "headSha",
    `live pull request #${number}`,
  ).toLowerCase();
  if (!FULL_COMMIT_RE.test(headSha)) {
    throw new TypeError(
      `live pull request #${number}.headSha must be a full commit SHA`,
    );
  }
  return {
    number,
    headSha,
    updatedAt: isoTime(
      record.updatedAt,
      `live pull request #${number}.updatedAt`,
    ),
  };
}

export function recheckLivePullHead(repo, candidate, spawn = spawnSync) {
  const normalized = reviewEpochIdentity(candidate);
  const live = readLivePullHead(repo, normalized.number, spawn);
  return {
    ...recheckReviewEpochCandidate(normalized, live.headSha),
    expectedHeadSha: normalized.headSha,
    updatedAt: live.updatedAt,
  };
}

const ACTIVITY_PAGE_SIZE = 100;
const GRAPHQL_ACTOR_FIELDS = `
  login
  __typename
  ... on User { databaseId }
  ... on Bot { databaseId }
  ... on Organization { databaseId }
`;
const GRAPHQL_COMMENT_FIELDS = `
  databaseId
  url
  body
  createdAt
  authorAssociation
  author { ${GRAPHQL_ACTOR_FIELDS} }
`;
const ISSUE_ACTIVITY_FIELDS = `
  number
  comments(first: 100) {
    totalCount
    nodes { ${GRAPHQL_COMMENT_FIELDS} }
  }
`;
const PULL_ACTIVITY_FIELDS = `
  ${ISSUE_ACTIVITY_FIELDS}
  reviews(first: 100) {
    totalCount
    nodes {
      databaseId url body submittedAt state
      commit { oid }
      author { ${GRAPHQL_ACTOR_FIELDS} }
    }
  }
  reviewThreads(first: 100) {
    totalCount
    nodes {
      comments(first: 100) {
        totalCount
        nodes { ${GRAPHQL_COMMENT_FIELDS} }
      }
    }
  }
`;
const OPEN_ISSUE_ACTIVITY_QUERY = `
  query($owner: String!, $name: String!, $endCursor: String) {
    repository(owner: $owner, name: $name) {
      issues(first: 100, after: $endCursor, states: OPEN,
        orderBy: { field: CREATED_AT, direction: ASC }) {
        nodes { ${ISSUE_ACTIVITY_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;
const OPEN_PULL_ACTIVITY_QUERY = `
  query($owner: String!, $name: String!, $endCursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(first: 20, after: $endCursor, states: OPEN,
        orderBy: { field: CREATED_AT, direction: ASC }) {
        nodes { ${PULL_ACTIVITY_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

/** Only positive listing evidence can skip history; unknown state still needs a full read. */
function excludedWithoutActivity(item, kind, referenceTime, closingPulls) {
  const context = `${kind} #${item.number}`;
  if (!isKnownHumanAccount(item.user)) return true;
  const labels = labelNames(item, context);
  if (labels.some((label) => SENSITIVE_LABEL_RE.test(label))) return true;
  if (kind === "issue") {
    if (
      EPIC_TITLE_RE.test(item.title) ||
      labels.some((label) => EPIC_LABEL_RE.test(label.trim()))
    )
      return true;
    if (closingPulls.has(item.number)) return true;
  } else {
    if (typeof item.draft !== "boolean")
      throw new TypeError(`${context}.draft must be a boolean`);
    if (item.draft || requestedReviewTargets(item, context).length > 0)
      return true;
  }
  return claimReasons(item, [], kind, context, referenceTime).length > 0;
}

function readSelectedActivity(repo, spawn, inventory) {
  const { issueItems, pullItems, referenceTime, openPullsByClosingIssue } =
    inventory;
  const selected = [];
  const skippedIssues = new Set();
  const skippedPulls = new Set();
  for (const [kind, items, skipped] of [
    ["issue", issueItems, skippedIssues],
    ["pull request", pullItems, skippedPulls],
  ]) {
    for (const item of items) {
      if (
        excludedWithoutActivity(
          item,
          kind,
          referenceTime,
          openPullsByClosingIssue,
        )
      )
        skipped.add(item.number);
      else selected.push({ kind, item });
    }
  }
  const selectedPages = Math.ceil(selected.length / 20);
  const completePages =
    Math.max(1, Math.ceil(issueItems.length / 100)) +
    Math.max(1, Math.ceil(pullItems.length / 20));
  // The complete path uses two paginated commands. Do not trade fewer
  // GraphQL pages for more commands or less room for overflow activity.
  if (selectedPages >= completePages || selectedPages > 2) return null;
  const issueNodes = [],
    pullNodes = [];
  for (let offset = 0; offset < selected.length; offset += 20) {
    const batch = selected.slice(offset, offset + 20);
    const fields = batch
      .map(({ kind, item }) => {
        if (!Number.isSafeInteger(item.number) || item.number <= 0)
          throw new TypeError("Invalid live item number");
        const pull = kind === "pull request";
        return `${pull ? "p" : "i"}${item.number}: ${pull ? "pullRequest" : "issue"}(number: ${item.number}) {
        id state updatedAt ${pull ? "headRefOid" : ""}
        ${pull ? PULL_ACTIVITY_FIELDS : ISSUE_ACTIVITY_FIELDS}
      }`;
      })
      .join("\n");
    const nodes = readGraphqlActivityNodes(
      repo,
      `query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) { ${fields} }
    }`,
      ".data.repository[]",
      spawn,
      "selected open activity",
      false,
    );
    if (nodes.length !== batch.length) throw new LiveInventoryChangedError();
    const byNumber = new Map(
      nodes.map((value) => {
        const node = asRecord(value, "selected open activity");
        return [node.number, node];
      }),
    );
    if (byNumber.size !== batch.length) throw new LiveInventoryChangedError();
    for (const { kind, item } of batch) {
      const node = byNumber.get(item.number);
      if (!node) throw new LiveInventoryChangedError();
      if (
        node.id !== item.node_id ||
        node.number !== item.number ||
        node.state !== "OPEN" ||
        Date.parse(node.updatedAt) !== Date.parse(item.updated_at) ||
        (kind === "pull request" && node.headRefOid !== item.head.sha)
      )
        throw new LiveInventoryChangedError();
      (kind === "issue" ? issueNodes : pullNodes).push(node);
    }
  }
  return { issueNodes, pullNodes, skippedIssues, skippedPulls };
}

function graphqlConnection(record, field, context) {
  const connection = asRecord(record[field], `${context}.${field}`);
  const totalCount = asNumberField(
    connection,
    "totalCount",
    `${context}.${field}`,
  );
  const nodes = asArrayField(connection, "nodes", `${context}.${field}`);
  if (totalCount > MAX_ACTIVITY_CONNECTION_ITEMS) {
    throw new RangeError(
      `${context}.${field} exceeds the complete ${MAX_ACTIVITY_CONNECTION_ITEMS}-record activity bound`,
    );
  }
  const expectedPageSize = Math.min(totalCount, ACTIVITY_PAGE_SIZE);
  if (nodes.length !== expectedPageSize) {
    throw new RangeError(
      `${context}.${field} returned ${nodes.length} of the expected ${expectedPageSize} initial activity records`,
    );
  }
  return {
    needsPagination: totalCount > ACTIVITY_PAGE_SIZE,
    nodes,
    totalCount,
  };
}

function readGhActivityPage(endpoint, pageNumber, context, spawn) {
  const separator = endpoint.includes("?") ? "&" : "?";
  const pagedEndpoint = `${endpoint}${separator}page=${pageNumber}`;
  const result = spawn(
    "gh",
    ["api", "--method", "GET", "--jq", ".[]", pagedEndpoint],
    {
      encoding: "utf8",
      maxBuffer: MAX_GH_REPORT_BYTES,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      typeof result.stderr === "string" && result.stderr.trim().length > 0
        ? `: ${result.stderr.trim()}`
        : "";
    throw new Error(`gh api failed for ${context} page ${pageNumber}${detail}`);
  }
  const records = parsePaginatedJson(
    result.stdout,
    `${context} page ${pageNumber}`,
  );
  if (records.length > ACTIVITY_PAGE_SIZE) {
    throw new RangeError(
      `${context} page ${pageNumber} returned ${records.length} records, exceeding the ${ACTIVITY_PAGE_SIZE}-record page bound`,
    );
  }
  return records;
}

function readOverflowActivity(endpoint, expectedCount, context, spawn) {
  const records = [];
  const maximumPages = Math.ceil(
    MAX_ACTIVITY_CONNECTION_ITEMS / ACTIVITY_PAGE_SIZE,
  );
  for (let pageNumber = 1; pageNumber <= maximumPages + 1; pageNumber += 1) {
    const page = readGhActivityPage(endpoint, pageNumber, context, spawn);
    if (pageNumber > maximumPages) {
      if (page.length > 0) {
        throw new RangeError(
          `${context} exceeds the complete ${MAX_ACTIVITY_CONNECTION_ITEMS}-record activity bound`,
        );
      }
      break;
    }
    records.push(...page);
    if (expectedCount !== null && records.length > expectedCount) {
      throw new RangeError(
        `${context} returned more than the ${expectedCount} records it reported`,
      );
    }
    if (page.length < ACTIVITY_PAGE_SIZE) break;
  }
  if (expectedCount !== null && records.length !== expectedCount) {
    throw new RangeError(
      `${context} returned ${records.length} records after reporting ${expectedCount}`,
    );
  }
  return records;
}

function activityItemNumber(record, field, context) {
  const url = asStringField(record, field, context);
  const match = url.match(/\/(?:issues|pulls)\/([1-9]\d*)$/);
  if (!match) {
    throw new TypeError(`${context}.${field} must end with an item number`);
  }
  return Number(match[1]);
}

function appendBoundedActivity(target, value, context) {
  if (target.length >= MAX_ACTIVITY_CONNECTION_ITEMS) {
    throw new RangeError(
      `${context} exceeds the complete ${MAX_ACTIVITY_CONNECTION_ITEMS}-record activity bound`,
    );
  }
  target.push(value);
}

function readGhSearchPullNumbers(repo, qualifier, spawn) {
  const query = `repo:${repo} is:pr is:open review:${qualifier}`;
  const result = spawn(
    "gh",
    [
      "api",
      "--method",
      "GET",
      "--paginate",
      "-f",
      `q=${query}`,
      "-f",
      "per_page=100",
      "--jq",
      ".items[]",
      "search/issues",
    ],
    {
      encoding: "utf8",
      maxBuffer: MAX_GH_REPORT_BYTES,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      result.stderr.trim().length > 0 ? `: ${result.stderr.trim()}` : "";
    throw new Error(`gh api failed for review:${qualifier}${detail}`);
  }
  const records = parsePaginatedJson(result.stdout, `review:${qualifier}`);
  if (records.length >= 1_000) {
    throw new RangeError(
      `review:${qualifier} reaches GitHub's 1000-result search bound`,
    );
  }
  const numbers = new Set();
  for (const [index, value] of records.entries()) {
    const number = asNumberField(
      asRecord(value, `review:${qualifier}[${index}]`),
      "number",
      `review:${qualifier}[${index}]`,
    );
    if (numbers.has(number)) {
      throw new TypeError(
        `duplicate review:${qualifier} result for #${number}`,
      );
    }
    numbers.add(number);
  }
  return numbers;
}

function readGhRestOpenActivity(repo, spawn) {
  const issueItems = readGhPages(
    `repos/${repo}/issues?state=open&per_page=100&sort=created&direction=asc`,
    spawn,
  )
    .map((value, index) => asRecord(value, `REST issues[${index}]`))
    .filter((item) => item.pull_request === undefined);
  const pullItems = readGhPages(
    `repos/${repo}/pulls?state=open&per_page=100&sort=created&direction=asc`,
    spawn,
  ).map((value, index) => asRecord(value, `REST pulls[${index}]`));
  if (issueItems.length > MAX_OPEN_ITEMS || pullItems.length > MAX_OPEN_ITEMS) {
    throw new RangeError(
      `Live discovery exceeds the ${MAX_OPEN_ITEMS}-item per-kind safety bound`,
    );
  }
  const oldestCreatedAt = [...issueItems, ...pullItems]
    .map((item, index) =>
      isoTime(item.created_at, `REST open items[${index}].created_at`),
    )
    .sort((left, right) => Date.parse(left) - Date.parse(right))[0];
  const since =
    oldestCreatedAt === undefined
      ? null
      : `since=${encodeURIComponent(oldestCreatedAt)}`;
  const issues = new Map();
  for (const item of issueItems) {
    const number = asNumberField(item, "number", "REST issue");
    if (issues.has(number))
      throw new TypeError(`duplicate issue activity for #${number}`);
    issues.set(number, []);
  }
  const pulls = new Map();
  for (const item of pullItems) {
    const number = asNumberField(item, "number", "REST pull request");
    if (pulls.has(number))
      throw new TypeError(`duplicate pull activity for #${number}`);
    pulls.set(number, {
      issueComments: [],
      inlineComments: [],
      reviews: [],
      reviewStatus: "none",
    });
  }
  const issueComments =
    since === null
      ? []
      : readGhPages(
          `repos/${repo}/issues/comments?per_page=100&sort=created&direction=asc&${since}`,
          spawn,
        );
  for (const [index, value] of issueComments.entries()) {
    const record = asRecord(value, `REST issue comments[${index}]`);
    const number = activityItemNumber(
      record,
      "issue_url",
      `REST issue comments[${index}]`,
    );
    if (issues.has(number)) {
      appendBoundedActivity(
        issues.get(number),
        record,
        `issue #${number}.comments`,
      );
    } else if (pulls.has(number)) {
      appendBoundedActivity(
        pulls.get(number).issueComments,
        record,
        `pull request #${number}.comments`,
      );
    }
  }
  const inlineComments =
    since === null || pulls.size === 0
      ? []
      : readGhPages(
          `repos/${repo}/pulls/comments?per_page=100&sort=created&direction=asc&${since}`,
          spawn,
        );
  for (const [index, value] of inlineComments.entries()) {
    const record = asRecord(value, `REST review comments[${index}]`);
    const number = activityItemNumber(
      record,
      "pull_request_url",
      `REST review comments[${index}]`,
    );
    if (pulls.has(number)) {
      appendBoundedActivity(
        pulls.get(number).inlineComments,
        record,
        `pull request #${number}.review comments`,
      );
    }
  }
  const approved = readGhSearchPullNumbers(repo, "approved", spawn);
  const changesRequested = readGhSearchPullNumbers(
    repo,
    "changes_requested",
    spawn,
  );
  for (const number of approved) {
    if (!pulls.has(number)) {
      throw new TypeError(`review:approved returned non-open pull #${number}`);
    }
    pulls.get(number).reviewStatus = "approved";
  }
  for (const number of changesRequested) {
    if (!pulls.has(number)) {
      throw new TypeError(
        `review:changes_requested returned non-open pull #${number}`,
      );
    }
    if (approved.has(number)) {
      throw new TypeError(`conflicting REST review status for pull #${number}`);
    }
    pulls.get(number).reviewStatus = "changes_requested";
  }
  return { issues, pulls };
}

function graphqlAccount(value, context) {
  if (value === null) return null;
  const actor = asRecord(value, context);
  const type = asStringField(actor, "__typename", context);
  const login = asStringField(actor, "login", context);
  return {
    id: Number.isInteger(actor.databaseId)
      ? actor.databaseId
      : `login:${login.toLowerCase()}`,
    login,
    type: type === "Bot" ? "Bot" : "User",
  };
}

function graphqlComment(value, context) {
  const comment = asRecord(value, context);
  return {
    id: asNumberField(comment, "databaseId", context),
    html_url: asStringField(comment, "url", context),
    user: graphqlAccount(comment.author, `${context}.author`),
    author_association: asStringField(comment, "authorAssociation", context),
    body: nullableText(comment.body, `${context}.body`),
    created_at: isoTime(comment.createdAt, `${context}.createdAt`),
  };
}

function graphqlReview(value, context) {
  const review = asRecord(value, context);
  const commit =
    review.commit === null
      ? null
      : asRecord(review.commit, `${context}.commit`);
  return {
    id: asNumberField(review, "databaseId", context),
    html_url: asStringField(review, "url", context),
    user: graphqlAccount(review.author, `${context}.author`),
    body: nullableText(review.body, `${context}.body`),
    submitted_at:
      review.submittedAt === null
        ? null
        : isoTime(review.submittedAt, `${context}.submittedAt`),
    state: asStringField(review, "state", context),
    commit_id:
      commit === null
        ? null
        : asStringField(commit, "oid", `${context}.commit`),
  };
}

function readGraphqlActivityNodes(
  repo,
  query,
  selector,
  spawn,
  context,
  paginate = true,
) {
  const [owner, name] = repo.split("/");
  const result = spawn(
    "gh",
    [
      "api",
      "graphql",
      "--method",
      "POST",
      ...(paginate ? ["--paginate"] : []),
      "-f",
      `query=${query}`,
      "-F",
      `owner=${owner}`,
      "-F",
      `name=${name}`,
      "--jq",
      selector,
    ],
    {
      encoding: "utf8",
      maxBuffer: MAX_GH_REPORT_BYTES,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      result.stderr.trim().length > 0 ? `: ${result.stderr.trim()}` : "";
    throw new Error(`gh api graphql failed for ${context}${detail}`);
  }
  return parsePaginatedJson(result.stdout, context);
}

export function createGhCommandBudget(spawn = spawnSync) {
  let count = 0;
  return {
    get count() {
      return count;
    },
    run: (command, args, options) => {
      if (count >= MAX_API_READS) {
        throw new RangeError(
          `Live discovery exceeds the ${MAX_API_READS}-command safety bound`,
        );
      }
      count += 1;
      return spawn(command, args, options);
    },
  };
}

export class LiveReportLockContentionError extends Error {
  constructor(
    message = "live report lock contention: another report for this GitHub identity is already discovering activity",
  ) {
    super(message);
    this.name = "LiveReportLockContentionError";
  }
}

export function readGhAuthenticatedIdentity(spawn = spawnSync) {
  const result = spawn(
    "gh",
    [
      "api",
      "--hostname",
      "github.com",
      "--method",
      "GET",
      "--jq",
      "{id: .id, login: .login}",
      "user",
    ],
    {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      result.stderr.trim().length > 0 ? `: ${result.stderr.trim()}` : "";
    throw new Error(`gh api failed for authenticated identity${detail}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (cause) {
    throw new SyntaxError(
      "gh api returned malformed JSON for authenticated identity",
      { cause },
    );
  }
  const identity = asRecord(parsed, "GitHub authenticated identity");
  const id = asNumberField(identity, "id", "GitHub authenticated identity");
  const login = asStringField(
    identity,
    "login",
    "GitHub authenticated identity",
  );
  if (id <= 0 || login.length === 0) {
    throw new TypeError("GitHub authenticated identity is invalid");
  }
  return { host: "github.com", id, login };
}

function submissionRead(endpoint, spawn) {
  const result = spawn(
    "gh",
    ["api", "--hostname", "github.com", "--method", "GET", endpoint],
    { encoding: "utf8", maxBuffer: MAX_GH_REPORT_BYTES, windowsHide: true },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) return undefined;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return undefined;
  }
}

function submissionExemption(repo, identity, spawn) {
  const { login, id } = identity;
  const [owner] = repo.split("/");
  if (owner.toLowerCase() === login.toLowerCase()) {
    const repository = submissionRead(`repos/${repo}`, spawn);
    if (
      repository?.owner?.id === id &&
      typeof repository.full_name === "string" &&
      repository.full_name.toLowerCase() === repo.toLowerCase()
    ) return "team";
  }
  const permission = submissionRead(
    `repos/${repo}/collaborators/${login}/permission`,
    spawn,
  );
  if (
    permission?.user?.id === id &&
    ["admin", "maintain", "write"].includes(permission.permission)
  ) return "maintainer";
  const membership = submissionRead(`user/memberships/orgs/${owner}`, spawn);
  if (
    membership?.state === "active" &&
    membership.user?.id === id &&
    typeof membership.organization?.login === "string" &&
    membership.organization.login.toLowerCase() === owner.toLowerCase()
  ) return "team";
  return null;
}

function checkSubmission(repo, identity, spawn) {
  const { id, login } = identity;
  if (!Number.isSafeInteger(id) || !/^[A-Za-z0-9-]+$/u.test(login)) {
    throw new TypeError("Check the GitHub account before submitting");
  }
  const endpoint = `repos/${repo}/issues?state=open&creator=${encodeURIComponent(login)}&per_page=${ACTIVITY_PAGE_SIZE}&sort=created&direction=desc`;
  const seen = new Set();
  const openPullRequests = [];
  for (let page = 1; ; page += 1) {
    const items = submissionRead(`${endpoint}&page=${page}`, spawn);
    if (!Array.isArray(items) || items.length > ACTIVITY_PAGE_SIZE) {
      throw new TypeError("Incomplete open-item inventory. Stop before submitting.");
    }
    for (const item of items) {
      const record = asRecord(item, "open item");
      const number = asNumberField(record, "number", "open item");
      const isPull = record.pull_request !== undefined;
      const url = `https://github.com/${repo}/${isPull ? "pull" : "issues"}/${number}`;
      if (
        !Number.isSafeInteger(number) || number <= 0 || seen.has(number) ||
        record.state !== "open" || accountId(record.user) !== id ||
        accountLogin(record.user).toLowerCase() !== login.toLowerCase() ||
        asStringField(record, "html_url", "open item").toLowerCase() !== url.toLowerCase()
      ) {
        throw new Error("Cannot verify the repository, author or open items. Stop before submitting.");
      }
      seen.add(number);
      if (isPull) openPullRequests.push(number);
      if (openPullRequests.length === AUTHOR_OPEN_LIMIT) break;
    }
    if (openPullRequests.length === AUTHOR_OPEN_LIMIT || items.length < ACTIVITY_PAGE_SIZE) break;
  }
  const atLimit = openPullRequests.length === AUTHOR_OPEN_LIMIT;
  const exemption = atLimit ? submissionExemption(repo, identity, spawn) : null;
  const canOpen = !atLimit || exemption !== null;
  if (canOpen) {
    const current = readGhAuthenticatedIdentity(spawn);
    if (current.id !== id || current.login !== login) {
      throw new Error("GitHub identity changed. Stop before submitting.");
    }
  }
  return { repository: repo, author: login, openPullRequests, atLimit, exemption, canOpen };
}

function fileSystemErrorCode(error) {
  return error && typeof error === "object" && "code" in error
    ? error.code
    : null;
}

function assertLiveReportPrivatePath(path, context, kind) {
  const stats = lstatSync(path);
  const kindMatches =
    kind === "directory" ? stats.isDirectory() : stats.isFile();
  if (stats.isSymbolicLink() || !kindMatches) {
    throw new TypeError(`${context} must be a real ${kind}`);
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  if (Number.isInteger(uid) && stats.uid !== uid) {
    throw new TypeError(`${context} must belong to the current user`);
  }
  if (platform() !== "win32" && (stats.mode & 0o077) !== 0) {
    throw new TypeError(`${context} permissions must exclude group and others`);
  }
  return stats;
}

function processIsRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (fileSystemErrorCode(error) === "ESRCH") return false;
    if (fileSystemErrorCode(error) === "EPERM") return true;
    throw error;
  }
}

function hashProcessIdentity(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function readLiveReportProcessIdentity(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new TypeError("live report process ID must be a positive integer");
  }
  if (!processIsRunning(pid)) return null;
  const operatingSystem = platform();
  if (operatingSystem === "linux") {
    let source;
    try {
      source = readFileSync(`/proc/${pid}/stat`, "utf8");
    } catch (error) {
      if (fileSystemErrorCode(error) === "ENOENT") return null;
      throw error;
    }
    const commandEnd = source.lastIndexOf(")");
    const fields = source
      .slice(commandEnd + 2)
      .trim()
      .split(/\s+/u);
    const startTime = fields[19];
    if (commandEnd < 1 || !/^\d+$/u.test(startTime ?? "")) {
      throw new TypeError("Linux returned an invalid process birth identity");
    }
    return hashProcessIdentity(`linux:${startTime}`);
  }
  if (
    operatingSystem === "darwin" ||
    operatingSystem === "freebsd" ||
    operatingSystem === "openbsd"
  ) {
    const result = spawnSync(
      existsSync("/bin/ps") ? "/bin/ps" : "ps",
      ["-o", "lstart=", "-p", String(pid)],
      { encoding: "utf8", maxBuffer: 64 * 1024, windowsHide: true },
    );
    if (result.error) throw result.error;
    if (result.status !== 0 || result.stdout.trim() === "") {
      if (!processIsRunning(pid)) return null;
      throw new Error("could not read the process birth identity from ps");
    }
    return hashProcessIdentity(`${operatingSystem}:${result.stdout.trim()}`);
  }
  if (operatingSystem === "win32") {
    const result = spawnSync(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`,
      ],
      { encoding: "utf8", maxBuffer: 64 * 1024, windowsHide: true },
    );
    if (result.error) throw result.error;
    if (result.status !== 0 || !/^\d+$/u.test(result.stdout.trim())) {
      if (!processIsRunning(pid)) return null;
      throw new Error("could not read the Windows process birth identity");
    }
    return hashProcessIdentity(`win32:${result.stdout.trim()}`);
  }
  throw new Error(
    `live report locking does not support process identity on ${operatingSystem}`,
  );
}

function readProcessLease(value, context) {
  const record = asRecord(value, context);
  const pid = asNumberField(record, "pid", context);
  const processIdentity = asStringField(record, "processIdentity", context);
  if (
    !Number.isInteger(pid) ||
    pid <= 0 ||
    !LIVE_REPORT_PROCESS_IDENTITY_RE.test(processIdentity)
  ) {
    throw new TypeError(`${context} is invalid`);
  }
  return { pid, processIdentity };
}

function processLeaseIsActive(lease) {
  const currentIdentity = readLiveReportProcessIdentity(lease.pid);
  return currentIdentity !== null && currentIdentity === lease.processIdentity;
}

export function defaultLiveReportLockRoot() {
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  if (Number.isInteger(uid) && uid >= 0) {
    return join("/tmp", `${LIVE_REPORT_LOCK_DIRECTORY}-${uid}`);
  }
  const identity = userInfo();
  const key = createHash("sha256")
    .update(`${identity.username}\0${identity.homedir}`)
    .digest("hex")
    .slice(0, 16);
  return join(identity.homedir, `.${LIVE_REPORT_LOCK_DIRECTORY}-${key}`);
}

export function ensureLiveReportLockRoot(
  rootPath = defaultLiveReportLockRoot(),
) {
  try {
    mkdirSync(rootPath, { mode: 0o700 });
  } catch (error) {
    if (fileSystemErrorCode(error) !== "EEXIST") throw error;
  }
  assertLiveReportPrivatePath(rootPath, "live report lock root", "directory");
  return rootPath;
}

function readLiveReportLockOwner(lockPath) {
  let source;
  try {
    assertLiveReportPrivatePath(
      join(lockPath, LIVE_REPORT_LOCK_OWNER_FILE),
      "live report lock owner",
      "file",
    );
    source = readFileSync(join(lockPath, LIVE_REPORT_LOCK_OWNER_FILE), "utf8");
  } catch (error) {
    if (fileSystemErrorCode(error) === "ENOENT") return null;
    throw error;
  }
  const owner = asRecord(JSON.parse(source), "live report lock owner");
  const schemaVersion = asNumberField(
    owner,
    "schemaVersion",
    "live report lock owner",
  );
  const processLease = readProcessLease(owner, "live report lock owner");
  const ownerToken = asStringField(
    owner,
    "ownerToken",
    "live report lock owner",
  );
  if (schemaVersion !== 2 || !LIVE_REPORT_TOKEN_RE.test(ownerToken)) {
    throw new TypeError("live report lock owner is invalid");
  }
  return { ...processLease, ownerToken };
}

function liveReportCommandDirectory(lockPath) {
  return join(lockPath, LIVE_REPORT_LOCK_COMMAND_DIRECTORY);
}

function readLiveReportCommandLease(path) {
  assertLiveReportPrivatePath(path, "live report command lease", "file");
  const record = asRecord(
    JSON.parse(readFileSync(path, "utf8")),
    "live report command lease",
  );
  const schemaVersion = asNumberField(
    record,
    "schemaVersion",
    "live report command lease",
  );
  const ownerToken = asStringField(
    record,
    "ownerToken",
    "live report command lease",
  );
  const startedAtMs = asNumberField(
    record,
    "startedAtMs",
    "live report command lease",
  );
  const helper = readProcessLease(record.helper, "live report command helper");
  const child =
    record.child === null
      ? null
      : readProcessLease(record.child, "live report GitHub child");
  if (
    schemaVersion !== 1 ||
    !LIVE_REPORT_TOKEN_RE.test(ownerToken) ||
    !Number.isSafeInteger(startedAtMs) ||
    startedAtMs <= 0
  ) {
    throw new TypeError("live report command lease is invalid");
  }
  return { child, helper, ownerToken, startedAtMs };
}

function liveReportCommandIsActive(lease, ownerToken) {
  if (lease.ownerToken !== ownerToken) {
    throw new TypeError("live report command lease owner does not match");
  }
  if (processLeaseIsActive(lease.helper)) return true;
  if (lease.child !== null && processLeaseIsActive(lease.child)) return true;
  if (lease.child === null) {
    throw new LiveReportLockContentionError(
      "live report lock contention: a stopped helper left an unpublished GitHub child identity; elapsed time cannot prove the child stopped. Stop all local discovery processes before manually removing this lock",
    );
  }
  return false;
}

function liveReportHasActiveCommand(lockPath, ownerToken) {
  const commandDirectory = liveReportCommandDirectory(lockPath);
  let entries;
  try {
    assertLiveReportPrivatePath(
      commandDirectory,
      "live report command directory",
      "directory",
    );
    entries = readdirSync(commandDirectory, { withFileTypes: true });
  } catch (error) {
    if (fileSystemErrorCode(error) === "ENOENT" && !existsSync(lockPath)) {
      return false;
    }
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile()) {
      throw new TypeError("live report command directory is invalid");
    }
    if (!/^lease-[a-f0-9]{32}\.json$/u.test(entry.name)) continue;
    let lease;
    try {
      lease = readLiveReportCommandLease(join(commandDirectory, entry.name));
    } catch (error) {
      // A helper removes its lease only after its child has closed.
      if (fileSystemErrorCode(error) === "ENOENT") continue;
      throw error;
    }
    if (liveReportCommandIsActive(lease, ownerToken)) return true;
  }
  return false;
}

function assertLiveReportLockDirectory(lockPath) {
  assertLiveReportPrivatePath(lockPath, "live report lock", "directory");
}

function enterLiveReportLockTransition(lockPath) {
  const transitionPath = `${lockPath}.transition`;
  // Ownership changes and command startup share this atomic mkdir guard. Never
  // reclaim the guard: checking a token or dead PID before renaming it would
  // recreate the same ABA race that this guard prevents for the report lock.
  // A crash here requires manual recovery after all local reports are stopped.
  try {
    mkdirSync(transitionPath, { mode: 0o700 });
  } catch (error) {
    if (fileSystemErrorCode(error) !== "EEXIST") throw error;
    throw new LiveReportLockContentionError(
      `live report lock contention: transition guard exists at ${transitionPath}; retry after the other report finishes. If it persists, stop all local reports before manually removing this guard`,
    );
  }
  return transitionPath;
}

function cleanupPreservingFailure(cleanup, failed, context) {
  try {
    cleanup();
  } catch (error) {
    if (!failed) throw error;
    // error-policy:J6 Cleanup cannot replace the operation's primary failure.
    const detail = error instanceof Error ? error.message : String(error);
    try {
      writeProcessDescriptor(
        2,
        Buffer.from(`${context} also failed: ${detail}\n`),
      );
    } catch {
      // The primary failure still wins if its secondary diagnostic cannot write.
    }
  }
}

function withLiveReportLockTransition(lockPath, operation) {
  const transitionPath = enterLiveReportLockTransition(lockPath);
  let failed = true;
  try {
    const result = operation();
    failed = false;
    return result;
  } finally {
    cleanupPreservingFailure(
      () => rmdirSync(transitionPath),
      failed,
      "Slop lock transition cleanup",
    );
  }
}

async function withLiveReportLockTransitionAsync(lockPath, operation) {
  const transitionPath = enterLiveReportLockTransition(lockPath);
  let failed = true;
  try {
    const result = await operation();
    failed = false;
    return result;
  } finally {
    cleanupPreservingFailure(
      () => rmdirSync(transitionPath),
      failed,
      "Slop lock transition cleanup",
    );
  }
}

function prepareLiveReportLockCandidate(lockPath, ownerToken, processIdentity) {
  const candidatePath = `${lockPath}.candidate-${process.pid}-${ownerToken}`;
  mkdirSync(candidatePath, { mode: 0o700 });
  try {
    mkdirSync(liveReportCommandDirectory(candidatePath), { mode: 0o700 });
    writeFileSync(
      join(candidatePath, LIVE_REPORT_LOCK_OWNER_FILE),
      `${JSON.stringify({
        schemaVersion: 2,
        pid: process.pid,
        processIdentity,
        ownerToken,
      })}\n`,
      { flag: "wx", mode: 0o600 },
    );
    return candidatePath;
  } catch (error) {
    cleanupPreservingFailure(
      () => rmSync(candidatePath, { force: true, recursive: true }),
      true,
      "Slop lock candidate cleanup",
    );
    throw error;
  }
}

function liveReportLockKey(identity) {
  return createHash("sha256")
    .update(`${identity.host}:${identity.id}`)
    .digest("hex");
}

function writeLiveReportCommandLease(path, lease, replace = false) {
  if (!replace) {
    writeFileSync(path, `${JSON.stringify(lease)}\n`, {
      flag: "wx",
      mode: 0o600,
    });
    return;
  }
  const nextPath = `${path}.next-${process.pid}-${randomBytes(16).toString("hex")}`;
  try {
    writeFileSync(nextPath, `${JSON.stringify(lease)}\n`, {
      flag: "wx",
      mode: 0o600,
    });
    renameSync(nextPath, path);
  } catch (error) {
    try {
      rmSync(nextPath, { force: true });
    } catch {
      // The original lease-write failure remains primary.
    }
    throw error;
  }
}

function spawnLockedGh(lockPath, ownerToken, command, args, options = {}) {
  if (
    command !== "gh" ||
    !Array.isArray(args) ||
    args.some((argument) => typeof argument !== "string")
  ) {
    throw new TypeError("live report lock may execute only a gh argument list");
  }
  if (options.encoding !== undefined && options.encoding !== "utf8") {
    throw new TypeError("live report gh commands require utf8 output");
  }
  const maxBuffer = options.maxBuffer ?? 1024 * 1024;
  if (
    !Number.isSafeInteger(maxBuffer) ||
    maxBuffer <= 0 ||
    maxBuffer > 256 * 1024 * 1024
  ) {
    throw new RangeError("live report gh command maxBuffer is invalid");
  }
  const commandToken = randomBytes(16).toString("hex");
  const requestPath = join(
    liveReportCommandDirectory(lockPath),
    `request-${commandToken}.json`,
  );
  withLiveReportLockTransition(lockPath, () => {
    const owner = readLiveReportLockOwner(lockPath);
    if (owner === null || owner.ownerToken !== ownerToken) {
      throw new Error(
        "live report lock ownership changed before command request",
      );
    }
    assertLiveReportPrivatePath(
      liveReportCommandDirectory(lockPath),
      "live report command directory",
      "directory",
    );
    writeFileSync(
      requestPath,
      `${JSON.stringify({ args, maxBuffer, ownerToken, schemaVersion: 1 })}\n`,
      { flag: "wx", mode: 0o600 },
    );
  });
  let result;
  try {
    result = spawnSync(
      process.execPath,
      [
        fileURLToPath(import.meta.url),
        LIVE_REPORT_LOCKED_GH_ARGUMENT,
        lockPath,
        ownerToken,
        commandToken,
      ],
      {
        encoding: "utf8",
        env: { ...(options.env ?? process.env), GH_HOST: "github.com" },
        maxBuffer: Math.min(maxBuffer + 1024 * 1024, 256 * 1024 * 1024),
        windowsHide: true,
      },
    );
  } catch (error) {
    cleanupPreservingFailure(
      () => rmSync(requestPath, { force: true }),
      true,
      "Slop command request cleanup",
    );
    throw error;
  }
  try {
    rmSync(requestPath, { force: true });
  } catch (error) {
    if (!result.error && result.status === 0) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    result.stderr = `${result.stderr ?? ""}Slop command request cleanup also failed: ${detail}\n`;
  }
  return result;
}

export function acquireLiveReportLock(identity, options = {}) {
  const record = asRecord(identity, "GitHub authenticated identity");
  const id = asNumberField(record, "id", "GitHub authenticated identity");
  const login = asStringField(record, "login", "GitHub authenticated identity");
  const host = asStringField(record, "host", "GitHub authenticated identity");
  if (id <= 0 || login.length === 0 || host !== "github.com") {
    throw new TypeError("GitHub authenticated identity is invalid");
  }
  const root = ensureLiveReportLockRoot(
    options.rootPath ?? defaultLiveReportLockRoot(),
  );
  const key = liveReportLockKey({ host, id });
  const lockPath = join(root, `${key}.lock`);
  const ownerToken = randomBytes(16).toString("hex");
  const processIdentity = readLiveReportProcessIdentity(process.pid);
  if (processIdentity === null) {
    throw new Error("could not establish the live report process identity");
  }
  let acquired = false;
  try {
    withLiveReportLockTransition(lockPath, () => {
      const candidatePath = prepareLiveReportLockCandidate(
        lockPath,
        ownerToken,
        processIdentity,
      );
      let candidateAtPath = true;
      let failed = true;
      try {
        if (!existsSync(lockPath)) {
          renameSync(candidatePath, lockPath);
          candidateAtPath = false;
          acquired = true;
          failed = false;
          return;
        }
        assertLiveReportLockDirectory(lockPath);
        const currentOwner = readLiveReportLockOwner(lockPath);
        if (currentOwner === null) {
          throw new Error("live report lock owner is missing");
        }
        if (
          processLeaseIsActive(currentOwner) ||
          liveReportHasActiveCommand(lockPath, currentOwner.ownerToken)
        ) {
          throw new LiveReportLockContentionError();
        }
        const stalePath = `${lockPath}.stale-${process.pid}-${randomBytes(16).toString("hex")}`;
        renameSync(lockPath, stalePath);
        renameSync(candidatePath, lockPath);
        candidateAtPath = false;
        acquired = true;
        try {
          rmSync(stalePath, { force: true, recursive: true });
        } catch (error) {
          // No handle or child can exist for this new owner while the guard
          // is held. Revoke only our unpublished owner; a partially removed
          // stale directory is never restored as the authoritative lock.
          try {
            renameSync(lockPath, candidatePath);
            candidateAtPath = true;
            acquired = false;
          } catch (rollbackError) {
            const cleanupDetail =
              error instanceof Error ? error.message : String(error);
            const rollbackDetail =
              rollbackError instanceof Error
                ? rollbackError.message
                : String(rollbackError);
            throw new AggregateError(
              [error, rollbackError],
              `stale lock cleanup failed: ${cleanupDetail}; the new lock ownership could not be revoked: ${rollbackDetail}`,
            );
          }
          throw error;
        }
        failed = false;
      } finally {
        // A successfully moved candidate no longer exists at this path.
        // Only failed preparation/publication or successful revocation owns it.
        if (candidateAtPath) {
          cleanupPreservingFailure(
            () => rmSync(candidatePath, { force: true, recursive: true }),
            failed,
            "Slop lock candidate cleanup",
          );
        }
      }
    });
  } catch (error) {
    if (acquired) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `live report lock ownership was acquired at ${lockPath}, but acquisition cleanup did not finish: ${detail}. Stop all affected discovery processes before manual recovery; do not retry as if no lock was acquired`,
        { cause: error },
      );
    }
    throw error;
  }
  let released = false;
  let releaseCompleted = false;
  let releasedPath = null;
  return {
    spawn(command, args, options) {
      if (released) throw new Error("live report lock was already released");
      return spawnLockedGh(lockPath, ownerToken, command, args, options);
    },
    release() {
      if (releaseCompleted) return;
      try {
        withLiveReportLockTransition(lockPath, () => {
          if (!released) {
            const owner = readLiveReportLockOwner(lockPath);
            if (
              owner === null ||
              owner.pid !== process.pid ||
              owner.processIdentity !== processIdentity ||
              owner.ownerToken !== ownerToken
            ) {
              throw new Error(
                "live report lock ownership changed before release",
              );
            }
            // An interrupted helper can return before its GitHub child exits.
            // Retain ownership until a recorded child exits, or require manual
            // recovery if its identity was never published.
            if (liveReportHasActiveCommand(lockPath, ownerToken)) return;
            const destination = `${lockPath}.released-${process.pid}-${ownerToken}`;
            renameSync(lockPath, destination);
            released = true;
            releasedPath = destination;
          }
          // A retry cleans only this handle's saved tombstone. A successor may
          // already own lockPath; do not read or mutate its owner or commands.
          if (releasedPath !== null) {
            rmSync(releasedPath, { force: true, recursive: true });
            releasedPath = null;
          }
        });
        releaseCompleted = released;
      } catch (error) {
        if (released) {
          const detail = error instanceof Error ? error.message : String(error);
          throw new Error(
            `live report lock ownership was released, but cleanup did not finish: ${detail}`,
            { cause: error },
          );
        }
        throw error;
      }
    },
  };
}

function readLockedGhRequest(lockPath, ownerToken, commandToken) {
  if (
    !LIVE_REPORT_TOKEN_RE.test(ownerToken) ||
    !LIVE_REPORT_TOKEN_RE.test(commandToken)
  ) {
    throw new TypeError("locked GitHub command tokens are invalid");
  }
  const root = ensureLiveReportLockRoot(dirname(lockPath));
  if (
    dirname(lockPath) !== root ||
    !/^[a-f0-9]{64}\.lock$/u.test(basename(lockPath))
  ) {
    throw new TypeError("locked GitHub command path is invalid");
  }
  assertLiveReportLockDirectory(lockPath);
  const owner = readLiveReportLockOwner(lockPath);
  if (owner === null || owner.ownerToken !== ownerToken) {
    throw new Error("live report lock ownership changed before GitHub command");
  }
  const requestPath = join(
    liveReportCommandDirectory(lockPath),
    `request-${commandToken}.json`,
  );
  assertLiveReportPrivatePath(
    requestPath,
    "locked GitHub command request",
    "file",
  );
  const request = asRecord(
    JSON.parse(readFileSync(requestPath, "utf8")),
    "locked GitHub command request",
  );
  const schemaVersion = asNumberField(
    request,
    "schemaVersion",
    "locked GitHub command request",
  );
  const requestOwnerToken = asStringField(
    request,
    "ownerToken",
    "locked GitHub command request",
  );
  const maxBuffer = asNumberField(
    request,
    "maxBuffer",
    "locked GitHub command request",
  );
  if (
    schemaVersion !== 1 ||
    requestOwnerToken !== ownerToken ||
    !Number.isSafeInteger(maxBuffer) ||
    maxBuffer <= 0 ||
    maxBuffer > 256 * 1024 * 1024 ||
    !Array.isArray(request.args) ||
    request.args.some((argument) => typeof argument !== "string")
  ) {
    throw new TypeError("locked GitHub command request is invalid");
  }
  return { args: request.args, maxBuffer, requestPath };
}

function collectBoundedGhChild(child, maxBuffer) {
  return new Promise((resolvePromise) => {
    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let overflow = null;
    let spawnError = null;
    const collect = (chunks, chunk, stream) => {
      if (overflow !== null) return;
      const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (stream === "stdout") stdoutBytes += value.length;
      else stderrBytes += value.length;
      if (stdoutBytes > maxBuffer || stderrBytes > maxBuffer) {
        overflow = stream;
        child.kill("SIGTERM");
        return;
      }
      chunks.push(value);
    };
    child.once("error", (error) => {
      spawnError = error;
    });
    child.once("close", (status, signal) => {
      resolvePromise({
        error: spawnError,
        overflow,
        signal,
        status,
        stderr: Buffer.concat(stderr),
        stdout: Buffer.concat(stdout),
      });
    });
    // Failed spawn can lack streams. Still observe its error and close before
    // releasing startup ownership; do not reject the collector prematurely.
    child.stdout?.on("data", (chunk) => collect(stdout, chunk, "stdout"));
    child.stderr?.on("data", (chunk) => collect(stderr, chunk, "stderr"));
  });
}

function writeProcessDescriptor(descriptor, value) {
  if (value.length === 0) return;
  try {
    writeFileSync(descriptor, value);
  } catch (error) {
    if (fileSystemErrorCode(error) !== "EPIPE") throw error;
  }
}

async function runLockedGhCommand(lockPath, ownerToken, commandToken) {
  const request = readLockedGhRequest(lockPath, ownerToken, commandToken);
  const leasePath = join(
    liveReportCommandDirectory(lockPath),
    `lease-${commandToken}.json`,
  );
  const helperIdentity = readLiveReportProcessIdentity(process.pid);
  if (helperIdentity === null) {
    throw new Error("could not establish the GitHub command helper identity");
  }
  const lease = {
    schemaVersion: 1,
    ownerToken,
    startedAtMs: Date.now(),
    helper: { pid: process.pid, processIdentity: helperIdentity },
    child: null,
  };
  let result;
  let child;
  let childResult;
  let primaryFailure;
  let cleanupFailure;
  const stopOwnedChild = async () => {
    if (childResult === undefined || result !== undefined) return;
    try {
      child.kill("SIGTERM");
    } catch {
      // Termination failure cannot replace the original startup error.
    }
    try {
      result = await childResult;
    } catch {
      // Preserve the first failure after the owned child has settled.
    }
  };
  try {
    await withLiveReportLockTransitionAsync(lockPath, async () => {
      const currentOwner = readLiveReportLockOwner(lockPath);
      if (currentOwner === null || currentOwner.ownerToken !== ownerToken) {
        throw new Error(
          "live report lock ownership changed while starting GitHub command",
        );
      }
      writeLiveReportCommandLease(leasePath, lease);
      try {
        child = spawn("gh", request.args, {
          env: { ...process.env, GH_HOST: "github.com" },
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        });
        childResult = collectBoundedGhChild(child, request.maxBuffer);
        let published = false;
        if (Number.isInteger(child.pid) && child.pid > 0) {
          const childIdentity = readLiveReportProcessIdentity(child.pid);
          if (childIdentity !== null) {
            writeLiveReportCommandLease(
              leasePath,
              {
                ...lease,
                child: { pid: child.pid, processIdentity: childIdentity },
              },
              true,
            );
            published = true;
          }
        }
        // Release startup ownership only with a recorded child identity or
        // a positive close observation. A clock interval is not such evidence.
        if (!published) result = await childResult;
      } catch (error) {
        // This await must remain inside the transition guard. If the helper
        // dies first, the persistent guard requires explicit stopped-process
        // recovery rather than allowing a successor to race an unknown child.
        await stopOwnedChild();
        throw error;
      }
    });
    if (result === undefined) result = await childResult;
    if (result.error) throw result.error;
    if (result.overflow !== null) {
      throw new RangeError(
        `spawn gh ${result.overflow} exceeded the bounded output buffer`,
      );
    }
    if (result.status === null) {
      throw new Error(
        `gh terminated by ${result.signal ?? "an unknown signal"}`,
      );
    }
  } catch (error) {
    primaryFailure = error;
    await stopOwnedChild();
  } finally {
    for (const path of [leasePath, request.requestPath]) {
      try {
        rmSync(path, { force: true });
      } catch (error) {
        cleanupFailure ??= error;
      }
    }
  }
  if (primaryFailure !== undefined) throw primaryFailure;
  if (cleanupFailure !== undefined && result.status === 0) throw cleanupFailure;
  writeProcessDescriptor(1, result.stdout);
  writeProcessDescriptor(2, result.stderr);
  if (cleanupFailure !== undefined) {
    const detail =
      cleanupFailure instanceof Error
        ? cleanupFailure.message
        : String(cleanupFailure);
    writeProcessDescriptor(
      2,
      Buffer.from(`Slop GitHub command cleanup also failed: ${detail}\n`),
    );
  }
  process.exitCode = result.status;
}

function rateResource(value, context) {
  const resource = asRecord(value, context);
  const limit = asNumberField(resource, "limit", context);
  const remaining = asNumberField(resource, "remaining", context);
  const reset = asNumberField(resource, "reset", context);
  if (limit <= 0 || remaining < 0 || remaining > limit || reset <= 0) {
    throw new RangeError(`${context} contains an invalid rate budget`);
  }
  return { limit, remaining, reset };
}

const GRAPHQL_RATE_LIMIT_QUERY =
  "query SlopActivityRateLimit { rateLimit { limit remaining resetAt } }";

function readGhGraphqlRateLimit(spawn) {
  const result = spawn(
    "gh",
    [
      "api",
      "graphql",
      "--method",
      "POST",
      "-f",
      `query=${GRAPHQL_RATE_LIMIT_QUERY}`,
      "--jq",
      ".data.rateLimit",
    ],
    {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = `${result.stderr ?? ""}\n${result.stdout ?? ""}`.trim();
    if (/\b(?:secondary )?rate limit\b|abuse detection/iu.test(detail)) {
      return { rateLimited: true };
    }
    throw new Error(
      `gh api graphql failed for rate-limit preflight${detail ? `: ${detail}` : ""}`,
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (cause) {
    throw new SyntaxError(
      "gh api graphql returned malformed JSON for rate-limit preflight",
      { cause },
    );
  }
  const resource = asRecord(parsed, "GitHub GraphQL rate-limit preflight");
  const limit = asNumberField(
    resource,
    "limit",
    "GitHub GraphQL rate-limit preflight",
  );
  const remaining = asNumberField(
    resource,
    "remaining",
    "GitHub GraphQL rate-limit preflight",
  );
  const resetAt = nullableText(resource.resetAt, "GraphQL rate-limit resetAt");
  const reset = resetAt === null ? Number.NaN : Date.parse(resetAt) / 1000;
  if (
    limit <= 0 ||
    remaining < 0 ||
    remaining > limit ||
    !Number.isSafeInteger(reset) ||
    reset <= 0
  ) {
    throw new RangeError(
      "GitHub GraphQL rate-limit preflight contains an invalid rate budget",
    );
  }
  return { limit, remaining, reset, rateLimited: false };
}

export function readGhRateLimits(spawn = spawnSync) {
  const result = spawn(
    "gh",
    [
      "api",
      "--method",
      "GET",
      "--jq",
      "{resources: .resources | {core, graphql, search}}",
      "rate_limit",
    ],
    {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail =
      result.stderr.trim().length > 0 ? `: ${result.stderr.trim()}` : "";
    throw new Error(`gh api failed for rate_limit${detail}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (cause) {
    throw new SyntaxError("gh api returned malformed JSON for rate_limit", {
      cause,
    });
  }
  const resources = asRecord(
    asRecord(parsed, "GitHub rate limit response").resources,
    "GitHub rate limit resources",
  );
  const graphql = rateResource(resources.graphql, "GitHub GraphQL rate limit");
  const rest = rateResource(resources.core, "GitHub REST rate limit");
  const search = rateResource(resources.search, "GitHub Search rate limit");
  const directGraphql = readGhGraphqlRateLimit(spawn);
  return {
    graphqlLimit: directGraphql.rateLimited
      ? graphql.limit
      : directGraphql.limit,
    graphqlRemaining: directGraphql.rateLimited ? 0 : directGraphql.remaining,
    graphqlReset: directGraphql.rateLimited
      ? graphql.reset
      : directGraphql.reset,
    graphqlBudgetSource: directGraphql.rateLimited
      ? "direct-probe-rate-limited"
      : "direct-graphql",
    restLimit: rest.limit,
    restRemaining: rest.remaining,
    restReset: rest.reset,
    searchLimit: search.limit,
    searchRemaining: search.remaining,
    searchReset: search.reset,
  };
}

/** Reads open activity in two batches plus bounded overflow pagination. */
export function readGhOpenActivity(
  repo,
  spawn = spawnSync,
  rateLimits = null,
  inventory = null,
) {
  if (!REPOSITORY_RE.test(repo)) {
    throw new TypeError("Repository must use the owner/name form");
  }
  let limits = rateLimits;
  if (limits !== null) {
    const options = asRecord(limits, "GitHub rate limits");
    if (options.preflight === true) {
      limits = readGhRateLimits(spawn);
    }
  }
  if (limits !== null) {
    limits = asRecord(limits, "GitHub rate limits");
    const graphqlRemaining = asNumberField(
      limits,
      "graphqlRemaining",
      "GitHub rate limits",
    );
    const restRemaining = asNumberField(
      limits,
      "restRemaining",
      "GitHub rate limits",
    );
    const searchRemaining = asNumberField(
      limits,
      "searchRemaining",
      "GitHub rate limits",
    );
    if (graphqlRemaining < MIN_GRAPHQL_ACTIVITY_POINTS) {
      if (
        restRemaining < MIN_REST_ACTIVITY_REQUESTS ||
        searchRemaining < MIN_SEARCH_ACTIVITY_REQUESTS
      ) {
        throw new RangeError(
          "GitHub budgets cannot afford either complete GraphQL or REST activity discovery",
        );
      }
      return {
        ...readGhRestOpenActivity(repo, spawn),
        rateLimits: limits,
        source: "rest",
      };
    }
  }
  const selected =
    inventory === null ? null : readSelectedActivity(repo, spawn, inventory);
  const issueNodes =
    selected?.issueNodes ??
    readGraphqlActivityNodes(
      repo,
      OPEN_ISSUE_ACTIVITY_QUERY,
      ".data.repository.issues.nodes[]",
      spawn,
      "open issue activity",
    );
  const pullNodes =
    selected?.pullNodes ??
    readGraphqlActivityNodes(
      repo,
      OPEN_PULL_ACTIVITY_QUERY,
      ".data.repository.pullRequests.nodes[]",
      spawn,
      "open pull request activity",
    );
  if (issueNodes.length > MAX_OPEN_ITEMS || pullNodes.length > MAX_OPEN_ITEMS) {
    throw new RangeError(
      `Live discovery exceeds the ${MAX_OPEN_ITEMS}-item per-kind safety bound`,
    );
  }
  const issues = new Map();
  for (const [index, value] of issueNodes.entries()) {
    const context = `issue activity[${index}]`;
    const node = asRecord(value, context);
    const number = asNumberField(node, "number", context);
    if (issues.has(number))
      throw new TypeError(`duplicate issue activity for #${number}`);
    const comments = graphqlConnection(node, "comments", context);
    issues.set(
      number,
      comments.needsPagination
        ? readOverflowActivity(
            issueCommentsEndpoint(repo, number),
            comments.totalCount,
            `${context}.comments`,
            spawn,
          )
        : comments.nodes.map((comment, commentIndex) =>
            graphqlComment(comment, `${context}.comments[${commentIndex}]`),
          ),
    );
  }
  const pulls = new Map();
  for (const [index, value] of pullNodes.entries()) {
    const context = `pull activity[${index}]`;
    const node = asRecord(value, context);
    const number = asNumberField(node, "number", context);
    if (pulls.has(number))
      throw new TypeError(`duplicate pull activity for #${number}`);
    const commentConnection = graphqlConnection(node, "comments", context);
    const issueComments = commentConnection.needsPagination
      ? readOverflowActivity(
          issueCommentsEndpoint(repo, number),
          commentConnection.totalCount,
          `${context}.comments`,
          spawn,
        )
      : commentConnection.nodes.map((comment, commentIndex) =>
          graphqlComment(comment, `${context}.comments[${commentIndex}]`),
        );
    const reviewConnection = graphqlConnection(node, "reviews", context);
    const reviews = reviewConnection.needsPagination
      ? readOverflowActivity(
          pullReviewsEndpoint(repo, number),
          reviewConnection.totalCount,
          `${context}.reviews`,
          spawn,
        )
      : reviewConnection.nodes.map((review, reviewIndex) =>
          graphqlReview(review, `${context}.reviews[${reviewIndex}]`),
        );
    const threadConnection = graphqlConnection(node, "reviewThreads", context);
    let inlineComments;
    if (threadConnection.needsPagination) {
      inlineComments = readOverflowActivity(
        pullReviewCommentsEndpoint(repo, number),
        null,
        `${context}.review comments`,
        spawn,
      );
    } else {
      let expectedInlineComments = 0;
      let nestedPaginationNeeded = false;
      const initialInlineComments = threadConnection.nodes.flatMap(
        (thread, threadIndex) => {
          const threadContext = `${context}.reviewThreads[${threadIndex}]`;
          const record = asRecord(thread, threadContext);
          const comments = graphqlConnection(record, "comments", threadContext);
          expectedInlineComments += comments.totalCount;
          if (expectedInlineComments > MAX_ACTIVITY_CONNECTION_ITEMS) {
            throw new RangeError(
              `${context}.review comments exceeds the complete ${MAX_ACTIVITY_CONNECTION_ITEMS}-record activity bound`,
            );
          }
          nestedPaginationNeeded ||= comments.needsPagination;
          return comments.nodes.map((comment, commentIndex) =>
            graphqlComment(
              comment,
              `${threadContext}.comments[${commentIndex}]`,
            ),
          );
        },
      );
      inlineComments = nestedPaginationNeeded
        ? readOverflowActivity(
            pullReviewCommentsEndpoint(repo, number),
            expectedInlineComments,
            `${context}.review comments`,
            spawn,
          )
        : initialInlineComments;
    }
    pulls.set(number, { issueComments, inlineComments, reviews });
  }
  if (selected) {
    for (const number of selected.skippedIssues) issues.set(number, []);
    for (const number of selected.skippedPulls)
      pulls.set(number, { issueComments: [], inlineComments: [], reviews: [] });
  }
  return {
    issues,
    pulls,
    ...(limits === null ? {} : { rateLimits: limits }),
    source: selected ? "graphql-selected" : "graphql",
    ...(selected
      ? {
          skippedIssues: selected.skippedIssues,
          skippedPulls: selected.skippedPulls,
        }
      : {}),
  };
}

export function parseModelDisclosure(text) {
  const body = nullableText(text, "disclosure text");
  for (const line of declarationLines(body)) {
    const match = line.match(/^AI provider\/model\s*:\s*(.+)$/i);
    if (!match) continue;
    const pair = match[1].match(/^(.+?)\s+\/\s+(.+)$/);
    if (!pair) return null;
    const provider = pair[1].trim();
    const model = pair[2].trim();
    if (
      provider.length === 0 ||
      model.length === 0 ||
      isGenericProvider(provider) ||
      isGenericModel(model) ||
      PLACEHOLDER_RE.test(provider) ||
      PLACEHOLDER_RE.test(model) ||
      /[<>[\]]/.test(provider) ||
      /[<>[\]]/.test(model)
    ) {
      return null;
    }
    return { provider, model };
  }
  return null;
}

export function isBotAccount(account) {
  if (account === null) return false;
  const record = asRecord(account, "account");
  asStringField(record, "login", "account");
  if (record.type !== undefined && typeof record.type !== "string") {
    throw new TypeError("account.type must be a string when present");
  }
  return String(record.type).toLowerCase() === "bot";
}

export function isKnownHumanAccount(account) {
  if (account === null) return false;
  const record = asRecord(account, "account");
  if (record.type !== undefined && typeof record.type !== "string") {
    throw new TypeError("account.type must be a string when present");
  }
  return record.type === undefined || record.type.toLowerCase() === "user";
}

function normalizeComment(value, kind, index) {
  const context = `${kind}[${index}]`;
  const record = asRecord(value, context);
  return {
    id: asNumberField(record, "id", context),
    kind,
    url: asStringField(record, "html_url", context),
    author: accountLogin(record.user),
    authorId: accountId(record.user),
    authorKnown: record.user !== null,
    bot: isBotAccount(record.user),
    authorAssociation: asStringField(
      record,
      "author_association",
      context,
    ).toUpperCase(),
    body: nullableText(record.body, `${context}.body`),
    createdAt: isoTime(record.created_at, `${context}.created_at`),
  };
}

function normalizeComments(values, kind) {
  if (!Array.isArray(values)) {
    throw new TypeError(`${kind} response must be an array`);
  }
  return values
    .map((value, index) => normalizeComment(value, kind, index))
    .sort(compareComment);
}

function normalizeReview(value, index) {
  const context = `review[${index}]`;
  const record = asRecord(value, context);
  const commitId = nullableText(record.commit_id, `${context}.commit_id`);
  if (commitId.length > 0 && !FULL_COMMIT_RE.test(commitId)) {
    throw new TypeError(
      `${context}.commit_id must be a full commit SHA or null`,
    );
  }
  return {
    id: asNumberField(record, "id", context),
    kind: "review",
    url: asStringField(record, "html_url", context),
    author: accountLogin(record.user),
    authorId: accountId(record.user),
    bot: isBotAccount(record.user),
    body: nullableText(record.body, `${context}.body`),
    createdAt: optionalIsoTime(record.submitted_at, `${context}.submitted_at`),
    state: asStringField(record, "state", context).toUpperCase(),
    commitId: commitId.length === 0 ? null : commitId.toLowerCase(),
  };
}

function normalizeReviews(values) {
  if (!Array.isArray(values)) {
    throw new TypeError("review response must be an array");
  }
  return values
    .map((value, index) => normalizeReview(value, index))
    .sort(compareComment);
}

export function auditCommentDisclosures(comments) {
  return comments
    .filter(
      (comment) =>
        comment.authorKnown &&
        !comment.bot &&
        comment.body.trim().length > 0 &&
        (hasClaimSignal(comment.body, CONTRIBUTION_CLAIM_RE) ||
          hasAiProvenanceSignal(comment.body)) &&
        !hasHumanOnlyClaimFooter(comment.body) &&
        parseModelDisclosure(comment.body) === null,
    )
    .map(({ id, kind, url, author }) => ({ id, kind, url, author }));
}

export function extractEvidenceRows(body) {
  const source = nullableText(body, "PR body");
  const markers = [...source.matchAll(EVIDENCE_MARKER_RE)].map((match) => ({
    id: match[1].toLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));
  const rows = new Map();
  for (let index = 0; index < markers.length; index += 1) {
    const marker = markers[index];
    const next = markers[index + 1];
    rows.set(
      marker.id,
      boundEvidenceRow(
        source.slice(marker.end, next ? next.start : source.length),
      ),
    );
  }
  return rows;
}

function boundEvidenceRow(block) {
  const lines = block.split(/\r?\n/);
  const row = [];
  let started = false;
  let detailsDepth = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!started) {
      if (line.trim().length === 0) continue;
      started = true;
      row.push(line);
      detailsDepth = Math.max(
        0,
        detailsDepth +
          (line.match(/<details\b/gi) ?? []).length -
          (line.match(/<\/details>/gi) ?? []).length,
      );
      continue;
    }
    const nextContent = lines
      .slice(index + 1)
      .find((candidate) => candidate.trim().length > 0);
    const blankBeforeDetails =
      line.trim().length === 0 &&
      detailsDepth === 0 &&
      /^<details\b/i.test(nextContent?.trim() ?? "");
    if (
      detailsDepth === 0 &&
      !blankBeforeDetails &&
      (line.trim().length === 0 ||
        /^#/.test(line.trim()) ||
        (/^[-*]\s/.test(line) && !/^\s/.test(line)))
    ) {
      break;
    }
    row.push(line);
    detailsDepth = Math.max(
      0,
      detailsDepth +
        (line.match(/<details\b/gi) ?? []).length -
        (line.match(/<\/details>/gi) ?? []).length,
    );
  }
  return row.join("\n").trim();
}

function extractUrls(text) {
  const urls = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const raw = match[0].replace(/[.,;:!?]+$/, "");
    try {
      urls.push(new URL(raw));
    } catch {
      // error-policy:J3 Malformed contribution text is not an evidence URL.
    }
  }
  return urls;
}

function isUserAttachment(url) {
  return (
    url.protocol === "https:" &&
    url.hostname.toLowerCase() === "github.com" &&
    /^\/user-attachments\/assets\/[a-z0-9-]+$/i.test(url.pathname)
  );
}

/** True when the path's first two segments name the inspected repository. */
function namesRepository(segments, repository) {
  const [owner, name] = repository.toLowerCase().split("/");
  return (
    segments[0]?.toLowerCase() === owner && segments[1]?.toLowerCase() === name
  );
}

function isAllowedRepositoryArtifact(url, repository) {
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  if (host === "raw.githubusercontent.com") {
    return (
      segments.length >= 4 &&
      namesRepository(segments, repository) &&
      FULL_COMMIT_RE.test(segments[2])
    );
  }
  if (host !== "github.com") return false;
  return (
    (segments.length >= 5 &&
      namesRepository(segments, repository) &&
      segments[2] === "blob" &&
      FULL_COMMIT_RE.test(segments[3])) ||
    (segments.length === 7 &&
      namesRepository(segments, repository) &&
      segments[2] === "actions" &&
      segments[3] === "runs" &&
      /^\d+$/.test(segments[4]) &&
      segments[5] === "artifacts" &&
      /^\d+$/.test(segments[6]))
  );
}

function isAllowedDomainArtifact(url) {
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (!DOMAIN_ARTIFACT_HOSTS.has(host)) return false;
  if (host === "solscan.io") {
    return /^\/tx\/[1-9A-HJ-NP-Za-km-z]{32,100}$/i.test(url.pathname);
  }
  return /^\/(?:tx|transaction)\/0x[a-f0-9]{64}$/i.test(url.pathname);
}

function hasAllowedEvidenceUrl(rowId, row, repository) {
  return extractUrls(row).some(
    (url) =>
      isUserAttachment(url) ||
      isAllowedRepositoryArtifact(url, repository) ||
      (rowId === "domain-artifacts" && isAllowedDomainArtifact(url)),
  );
}

function backendLogLikeLine(line) {
  if (
    /^(?:\d{4}-\d{2}-\d{2}T\S+\s+)?(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL)?\s*\[[A-Z][A-Za-z0-9_.-]{2,}\]\s+\S/.test(
      line,
    )
  ) {
    return true;
  }
  const structuredKeys = new Set(
    [...line.matchAll(/"(time|timestamp|level|message)"\s*:/gi)].map((match) =>
      match[1].toLowerCase(),
    ),
  );
  return structuredKeys.has("level") && structuredKeys.has("message");
}

function frontendLogLikeLine(line) {
  if (
    /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+https?:\/\/\S+\s+[1-5]\d\d\b/i.test(
      line,
    ) ||
    /(?:console\.(?:debug|info|log|warn|error)|\[(?:console|network)\])/i.test(
      line,
    )
  ) {
    return true;
  }
  const structuredKeys = new Set(
    [...line.matchAll(/"(method|url|status|statusCode)"\s*:/gi)].map((match) =>
      match[1].toLowerCase(),
    ),
  );
  return (
    structuredKeys.has("method") &&
    structuredKeys.has("url") &&
    (structuredKeys.has("status") || structuredKeys.has("statuscode"))
  );
}

function substantiveLogContent(content, rowId) {
  const plain = content
    .replaceAll(String.fromCodePoint(27), "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/^```[^\r\n]*|```$/gm, "")
    .trim();
  if (
    plain.length < 80 ||
    /<[^>]+>|\b(?:todo|tbd|lorem ipsum|example logs?|sample logs?|logs? (?:go|are) here)\b/i.test(
      plain,
    ) ||
    /\b(?:paste|insert|replace)\b[^\r\n]{0,30}\blogs?\b/i.test(plain)
  ) {
    return false;
  }
  const lines = plain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2) return false;
  const lineClassifier =
    rowId === "backend-logs" ? backendLogLikeLine : frontendLogLikeLine;
  if (lines.filter(lineClassifier).length >= 2) return true;

  const structuredKeys = new Set(
    [
      ...plain.matchAll(
        /"(time|timestamp|level|message|method|url|status|statusCode)"\s*:/gi,
      ),
    ].map((match) => match[1].toLowerCase()),
  );
  return rowId === "backend-logs"
    ? structuredKeys.has("message") &&
        structuredKeys.has("level") &&
        (structuredKeys.has("time") || structuredKeys.has("timestamp"))
    : structuredKeys.has("method") &&
        structuredKeys.has("url") &&
        (structuredKeys.has("status") || structuredKeys.has("statuscode"));
}

function hasSubstantiveInlineLogs(rowId, row) {
  if (rowId !== "backend-logs" && rowId !== "frontend-logs") return false;
  for (const match of row.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)) {
    if (substantiveLogContent(match[1], rowId)) return true;
  }
  return false;
}

function hasSpecificNotApplicableReason(row) {
  const match = row.match(NA_WITH_REASON_RE);
  if (!match) return false;
  const reason = match[1]
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/[*_`[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:!?]+$/, "");
  if (
    reason.length < 12 ||
    /https?:\/\//i.test(reason) ||
    /^(?:none|unknown|unspecified|not applicable|no reason|placeholder|tbd|todo)$/i.test(
      reason,
    ) ||
    /<[^>]+>|\[[^\]]+\]/.test(match[1])
  ) {
    return false;
  }
  return (reason.match(/[A-Za-z][A-Za-z0-9'-]*/g) ?? []).length >= 3;
}

/**
 * Audits a PR body's evidence rows. Repository artifacts count only when they
 * are immutable files or workflow artifacts of the inspected repository.
 */
export function auditPrEvidence(body, repository) {
  if (!REPOSITORY_RE.test(repository ?? "")) {
    throw new TypeError("evidence repository must use the owner/name form");
  }
  const rows = extractEvidenceRows(body);
  const findings = REQUIRED_EVIDENCE_ROWS.map((id) => {
    if (!rows.has(id)) return { id, status: "missing" };
    const row = rows.get(id);
    return {
      id,
      status:
        hasAllowedEvidenceUrl(id, row, repository) ||
        hasSubstantiveInlineLogs(id, row) ||
        hasSpecificNotApplicableReason(row)
          ? "ok"
          : "unsatisfied",
    };
  });
  return {
    ok: findings.every((finding) => finding.status === "ok"),
    findings,
  };
}

function itemSummary(item, context) {
  return {
    number: asNumberField(item, "number", context),
    title: asStringField(item, "title", context),
    url: asStringField(item, "html_url", context),
    author: accountLogin(item.user),
    labels: labelNames(item, context).sort((left, right) =>
      left.localeCompare(right),
    ),
  };
}

function claimReasons(item, comments, mode, context, referenceTime) {
  const reasons = [];
  const labels = labelNames(item, context);
  const claimLabel =
    mode === "issue" ? ISSUE_CLAIM_LABEL_RE : REVIEW_CLAIM_LABEL_RE;
  const matchedLabels = labels.filter(
    (label) => claimLabel.test(label) || BLOCKED_LABEL_RE.test(label),
  );
  if (matchedLabels.length > 0) {
    reasons.push(`labels: ${matchedLabels.sort().join(", ")}`);
  }

  const author = accountLogin(item.user);
  const authorId = accountId(item.user);
  const authorKey = author.toLowerCase();
  const assignees = asArrayField(item, "assignees", context)
    .filter((assignee) => !isBotAccount(assignee))
    .map((assignee) => ({
      id: accountId(assignee),
      login: accountLogin(assignee),
    }))
    .filter(
      (assignee) =>
        mode === "issue" ||
        !(
          (authorId !== null && assignee.id === authorId) ||
          assignee.login.toLowerCase() === authorKey
        ),
    )
    .map((assignee) => assignee.login);
  if (assignees.length > 0) {
    reasons.push(`assignees: ${assignees.sort().join(", ")}`);
  }

  const claimPattern = mode === "issue" ? ISSUE_CLAIM_RE : REVIEW_CLAIM_RE;
  const claimers = comments
    .filter(
      (comment) =>
        comment.authorKnown &&
        !comment.bot &&
        TRUSTED_CLAIM_ASSOCIATIONS.has(comment.authorAssociation) &&
        (mode === "issue" ||
          !(
            (authorId !== null && comment.authorId === authorId) ||
            comment.author.toLowerCase() === authorKey
          )) &&
        hasClaimSignal(comment.body, claimPattern) &&
        isRecent(comment.createdAt, referenceTime),
    )
    .map((comment) => comment.author)
    .filter((author, index, authors) => authors.indexOf(author) === index)
    .sort();
  if (claimers.length > 0)
    reasons.push(`claim comments: ${claimers.join(", ")}`);
  return reasons;
}

function requestedReviewTargets(item, context) {
  const users = asArrayField(item, "requested_reviewers", context).map(
    (value, index) => {
      const account = asRecord(
        value,
        `${context}.requested_reviewers[${index}]`,
      );
      return {
        key: `user:${accountLogin(account).toLowerCase()}`,
        label: accountLogin(account),
      };
    },
  );
  const teams = asArrayField(item, "requested_teams", context).map(
    (value, index) => {
      const team = asRecord(value, `${context}.requested_teams[${index}]`);
      const slug = asStringField(
        team,
        "slug",
        `${context}.requested_teams[${index}]`,
      );
      return { key: `team:${slug.toLowerCase()}`, label: `@${slug}` };
    },
  );
  return [...users, ...teams].sort((left, right) =>
    left.key.localeCompare(right.key),
  );
}

function reviewRequestStatus(targets) {
  return {
    active: targets.map((target) => target.label).sort(),
    stale: [],
  };
}

function currentHeadReviewStatus(item, reviews, context) {
  const head = asRecord(item.head, `${context}.head`);
  const headSha = asStringField(head, "sha", `${context}.head`).toLowerCase();
  if (!FULL_COMMIT_RE.test(headSha)) {
    throw new TypeError(`${context}.head.sha must be a full commit SHA`);
  }
  const author = accountLogin(item.user).toLowerCase();
  const authorId = accountId(item.user);
  const latestByReviewer = new Map();
  for (const review of reviews) {
    if (
      review.bot ||
      (authorId !== null && review.authorId === authorId) ||
      review.author.toLowerCase() === author
    ) {
      continue;
    }
    const isDecision = ["APPROVED", "CHANGES_REQUESTED"].includes(review.state);
    if (isDecision && review.createdAt === null) {
      throw new TypeError(
        `${context} review ${review.id} is missing the timestamp for its ${review.state} decision`,
      );
    }
    // GitHub returns a null reviewed commit when the exact reviewed history is
    // no longer reachable. Preserve the review for disclosure auditing, but it
    // cannot prove a decision against the current head.
    if (isDecision && review.commitId === null) continue;
    if (
      !["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state) ||
      review.createdAt === null ||
      review.commitId === null
    ) {
      continue;
    }
    const key =
      review.authorId === null
        ? `ghost:${review.id}`
        : `actor:${review.authorId}`;
    const submittedAt = Date.parse(review.createdAt);
    const previous = latestByReviewer.get(key);
    if (!previous || submittedAt > previous.submittedAt) {
      latestByReviewer.set(key, { submittedAt, reviews: [review] });
    } else if (submittedAt === previous.submittedAt) {
      previous.reviews.push(review);
    }
  }

  const approved = [];
  const changesRequested = [];
  for (const entry of latestByReviewer.values()) {
    const currentHeadStates = entry.reviews
      .filter((review) => review.commitId === headSha)
      .map((review) => review.state);
    if (currentHeadStates.includes("CHANGES_REQUESTED")) {
      changesRequested.push(entry.reviews[0].author);
    } else if (currentHeadStates.includes("APPROVED")) {
      approved.push(entry.reviews[0].author);
    }
  }
  return {
    approved: approved.sort(),
    changesRequested: changesRequested.sort(),
  };
}

function issueCommentsEndpoint(repo, number) {
  return `repos/${repo}/issues/${number}/comments?per_page=100`;
}

function pullReviewsEndpoint(repo, number) {
  return `repos/${repo}/pulls/${number}/reviews?per_page=100`;
}

function pullReviewCommentsEndpoint(repo, number) {
  return `repos/${repo}/pulls/${number}/comments?per_page=100`;
}

function listCommentsWhenPresent(item, countField, endpoint, kind, listPages) {
  const count = asNumberField(item, countField, `item #${item.number}`);
  return count === 0 ? [] : normalizeComments(listPages(endpoint), kind);
}

export function collectLiveReport(
  repo,
  listPages = readGhPages,
  now = new Date(),
  onProgress = () => {},
  openActivity = null,
  projectEligibleIssueLabels = DEFAULT_CONTRIBUTOR_READY_LABELS,
  authenticatedLogin = null,
) {
  if (!REPOSITORY_RE.test(repo)) {
    throw new TypeError("Repository must use the owner/name form");
  }
  if (
    authenticatedLogin !== null &&
    (typeof authenticatedLogin !== "string" || authenticatedLogin.length === 0)
  ) {
    throw new TypeError(
      "The authenticated login must be null or a non-empty string",
    );
  }
  const ownLogin =
    authenticatedLogin === null ? null : authenticatedLogin.toLowerCase();
  const referenceTime = nowTime(now);
  const snapshotCutoff = now.toISOString();
  const candidateLabelSet = new Set(
    eligibleIssueLabels(projectEligibleIssueLabels, "eligible issue labels"),
  );

  const issueEndpoint = `repos/${repo}/issues?state=open&per_page=100&sort=created&direction=asc`;
  const pullEndpoint = `repos/${repo}/pulls?state=open&per_page=100&sort=created&direction=asc`;
  const issueItems = listPages(issueEndpoint)
    .map((value, index) => asRecord(value, `issues[${index}]`))
    .filter((item) => item.pull_request === undefined)
    .sort((left, right) => left.number - right.number);
  const pullItems = listPages(pullEndpoint)
    .map((value, index) => asRecord(value, `pulls[${index}]`))
    .sort((left, right) => left.number - right.number);
  const openPullsByClosingIssue = new Map();
  for (const item of pullItems) {
    for (const issueNumber of closingIssueNumbers(item.body, repo)) {
      const pullNumbers = openPullsByClosingIssue.get(issueNumber) ?? [];
      pullNumbers.push(item.number);
      openPullsByClosingIssue.set(issueNumber, pullNumbers);
    }
  }
  if (issueItems.length > MAX_OPEN_ITEMS || pullItems.length > MAX_OPEN_ITEMS) {
    throw new RangeError(
      `Live discovery exceeds the ${MAX_OPEN_ITEMS}-item per-kind safety bound`,
    );
  }
  if (typeof openActivity === "function") {
    openActivity = openActivity({
      issueItems,
      pullItems,
      referenceTime,
      openPullsByClosingIssue,
    });
  }
  if (openActivity !== null) {
    const activity = asRecord(openActivity, "open activity");
    if (!(activity.issues instanceof Map) || !(activity.pulls instanceof Map)) {
      throw new TypeError("open activity must contain issue and pull maps");
    }
    const issueNumbers = new Set(issueItems.map((item) => item.number));
    const pullNumbers = new Set(pullItems.map((item) => item.number));
    if (
      activity.issues.size !== issueNumbers.size ||
      activity.pulls.size !== pullNumbers.size ||
      [...issueNumbers].some((number) => !activity.issues.has(number)) ||
      [...pullNumbers].some((number) => !activity.pulls.has(number))
    ) {
      throw new LiveInventoryChangedError();
    }
  }
  onProgress({ phase: "issues", current: 0, total: issueItems.length });

  const candidateIssues = [];
  const botIssues = [];
  const unknownAuthorIssues = [];
  const sensitiveIssues = [];
  const untriagedIssues = [];
  const claimedIssues = [];
  const issuesWithOpenPullRequests = [];
  const issueCommentAudits = [];

  for (const [index, item] of issueItems.entries()) {
    onProgress({
      phase: "issues",
      current: index + 1,
      total: issueItems.length,
    });
    const summary = itemSummary(item, `issue #${item.number}`);
    if (item.user === null) {
      unknownAuthorIssues.push(summary);
      continue;
    }
    if (isBotAccount(item.user)) {
      botIssues.push(summary);
      continue;
    }
    if (!isKnownHumanAccount(item.user)) {
      unknownAuthorIssues.push(summary);
      continue;
    }
    const comments =
      openActivity === null
        ? listCommentsWhenPresent(
            item,
            "comments",
            issueCommentsEndpoint(repo, summary.number),
            "issue-comment",
            listPages,
          )
        : normalizeComments(
            openActivity.issues.get(summary.number),
            "issue-comment",
          );
    const missing = auditCommentDisclosures(comments);
    if (missing.length > 0) {
      issueCommentAudits.push({ ...summary, missingModelDisclosures: missing });
    }

    const labels = labelNames(item, `issue #${summary.number}`);
    if (labels.some((label) => SENSITIVE_LABEL_RE.test(label))) {
      sensitiveIssues.push({
        number: summary.number,
        url: summary.url,
        reason: "security-sensitive label",
      });
      continue;
    }
    const epic =
      EPIC_TITLE_RE.test(summary.title) ||
      labels.some((label) => EPIC_LABEL_RE.test(label.trim()));
    if (epic) {
      untriagedIssues.push({
        ...summary,
        reason: epic
          ? "epic requires a bounded child issue"
          : `missing eligible maintainer label (${[...candidateLabelSet].sort().join(", ")})`,
      });
      continue;
    }
    const reasons = claimReasons(
      item,
      comments,
      "issue",
      `issue #${summary.number}`,
      referenceTime,
    );
    if (reasons.length > 0) {
      claimedIssues.push({ ...summary, claimReasons: reasons });
      continue;
    }
    const closingPullRequests =
      openPullsByClosingIssue.get(summary.number) ?? [];
    if (closingPullRequests.length > 0) {
      issuesWithOpenPullRequests.push({
        ...summary,
        closingPullRequests: [...closingPullRequests].sort(
          (left, right) => left - right,
        ),
      });
      continue;
    }
    candidateIssues.push(summary);
  }

  const reviewablePullRequests = [];
  const botPullRequests = [];
  const unknownAuthorPullRequests = [];
  const sensitivePullRequests = [];
  const draftPullRequests = [];
  const claimedPullRequests = [];
  const reviewedPullRequests = [];
  const changesRequestedPullRequests = [];
  const ownPullRequests = [];
  const pullRequestAudits = [];

  onProgress({ phase: "pull requests", current: 0, total: pullItems.length });
  for (const [index, item] of pullItems.entries()) {
    onProgress({
      phase: "pull requests",
      current: index + 1,
      total: pullItems.length,
    });
    const context = `pull request #${item.number}`;
    const summary = itemSummary(item, context);
    if (item.user === null) {
      unknownAuthorPullRequests.push(summary);
      continue;
    }
    if (isBotAccount(item.user)) {
      botPullRequests.push(summary);
      continue;
    }
    if (!isKnownHumanAccount(item.user)) {
      unknownAuthorPullRequests.push(summary);
      continue;
    }
    const labels = labelNames(item, context);
    if (labels.some((label) => SENSITIVE_LABEL_RE.test(label))) {
      sensitivePullRequests.push({
        number: summary.number,
        url: summary.url,
        reason: "security-sensitive label",
      });
      continue;
    }
    if (typeof item.draft !== "boolean") {
      throw new TypeError(`${context}.draft must be a boolean`);
    }
    // Pull-list responses do not guarantee comment counts, so all three
    // paginated comment surfaces are read explicitly.
    const pullActivity = openActivity?.pulls.get(summary.number);
    const issueComments = normalizeComments(
      pullActivity?.issueComments ??
        listPages(issueCommentsEndpoint(repo, summary.number)),
      "pr-comment",
    );
    const inlineComments = normalizeComments(
      pullActivity?.inlineComments ??
        listPages(pullReviewCommentsEndpoint(repo, summary.number)),
      "review-comment",
    );
    const reviews = normalizeReviews(
      pullActivity?.reviews ??
        listPages(pullReviewsEndpoint(repo, summary.number)),
    );
    const allComments = [...issueComments, ...inlineComments, ...reviews].sort(
      compareComment,
    );
    const body = nullableText(item.body, `${context}.body`);
    const requestedTargets = requestedReviewTargets(item, context);
    const requestStatus = reviewRequestStatus(requestedTargets);
    const fallbackReviewStatus = pullActivity?.reviewStatus ?? null;
    if (
      fallbackReviewStatus !== null &&
      !new Set(["none", "approved", "changes_requested"]).has(
        fallbackReviewStatus,
      )
    ) {
      throw new TypeError(`${context} has an invalid REST review status`);
    }
    const currentReviews =
      fallbackReviewStatus === "approved"
        ? { approved: ["GitHub REST review status"], changesRequested: [] }
        : fallbackReviewStatus === "changes_requested"
          ? {
              approved: [],
              changesRequested: ["GitHub REST review status"],
            }
          : currentHeadReviewStatus(item, reviews, context);
    const reviewState = {
      activeRequests: requestStatus.active,
      staleRequests: requestStatus.stale,
      currentHeadApprovals: currentReviews.approved,
      currentHeadChangesRequested: currentReviews.changesRequested,
    };
    const head = asRecord(item.head, `${context}.head`);
    const headSha = asStringField(head, "sha", `${context}.head`).toLowerCase();
    if (!FULL_COMMIT_RE.test(headSha)) {
      throw new TypeError(`${context}.head.sha must be a full commit SHA`);
    }
    const updatedAt = isoTime(item.updated_at, `${context}.updated_at`);
    const detailedSummary = {
      ...summary,
      updatedAt,
      headSha,
      reviewState: openActivity?.skippedPulls?.has(summary.number)
        ? {
            ...reviewState,
            currentHeadApprovals: null,
            currentHeadChangesRequested: null,
          }
        : reviewState,
    };
    pullRequestAudits.push({
      ...detailedSummary,
      bodyProviderModel: parseModelDisclosure(body),
      bodyHumanOnly: hasHumanOnlyPullRequestDeclaration(body),
      missingModelDisclosures: openActivity?.skippedPulls?.has(summary.number)
        ? null
        : auditCommentDisclosures(allComments),
      evidence: auditPrEvidence(body, repo),
    });

    const reasons = claimReasons(
      item,
      [...issueComments, ...inlineComments],
      "pull request",
      context,
      referenceTime,
    );
    if (requestStatus.active.length > 0) {
      reasons.push(
        `active review requests: ${requestStatus.active.join(", ")}`,
      );
    }
    if (item.draft) {
      draftPullRequests.push(detailedSummary);
      continue;
    }
    if (reasons.length > 0) {
      claimedPullRequests.push({ ...detailedSummary, claimReasons: reasons });
      continue;
    }
    if (currentReviews.changesRequested.length > 0) {
      changesRequestedPullRequests.push(detailedSummary);
      continue;
    }
    if (currentReviews.approved.length > 0) {
      reviewedPullRequests.push(detailedSummary);
      continue;
    }
    if (ownLogin !== null && item.user.login.toLowerCase() === ownLogin) {
      ownPullRequests.push(detailedSummary);
      continue;
    }
    reviewablePullRequests.push(detailedSummary);
  }

  const reviewEpoch = createReviewEpoch(reviewablePullRequests, snapshotCutoff);
  return {
    repository: repo,
    snapshot: { cutoff: snapshotCutoff },
    selection: {
      eligibleIssueLabels: [...candidateLabelSet].sort(),
      reviewEpoch,
    },
    totals: {
      openIssues: issueItems.length,
      openPullRequests: pullItems.length,
      candidateIssues: candidateIssues.length,
      reviewablePullRequests: reviewablePullRequests.length,
    },
    candidateIssues: candidateIssues.sort(compareByNumber),
    wantedIssues: candidateIssues
      .filter((issue) => issue.labels.some(isWantedLabel))
      .sort(compareByNumber),
    reviewablePullRequests: reviewablePullRequests.sort(compareByNumber),
    filtered: {
      botIssues: botIssues.sort(compareByNumber),
      unknownAuthorIssues: unknownAuthorIssues.sort(compareByNumber),
      sensitiveIssues: sensitiveIssues.sort(compareByNumber),
      untriagedIssues: untriagedIssues.sort(compareByNumber),
      claimedIssues: claimedIssues.sort(compareByNumber),
      issuesWithOpenPullRequests:
        issuesWithOpenPullRequests.sort(compareByNumber),
      botPullRequests: botPullRequests.sort(compareByNumber),
      unknownAuthorPullRequests:
        unknownAuthorPullRequests.sort(compareByNumber),
      sensitivePullRequests: sensitivePullRequests.sort(compareByNumber),
      draftPullRequests: draftPullRequests.sort(compareByNumber),
      claimedPullRequests: claimedPullRequests.sort(compareByNumber),
      reviewedPullRequests: reviewedPullRequests.sort(compareByNumber),
      changesRequestedPullRequests:
        changesRequestedPullRequests.sort(compareByNumber),
      ownPullRequests: ownPullRequests.sort(compareByNumber),
    },
    audits: {
      skipped: {
        reason: "Excluded by listing metadata; activity history was not read",
        issues: [...(openActivity?.skippedIssues ?? [])].sort((a, b) => a - b),
        pullRequests: [...(openActivity?.skippedPulls ?? [])].sort(
          (a, b) => a - b,
        ),
      },
      issueComments: issueCommentAudits.sort(compareByNumber),
      pullRequests: pullRequestAudits.sort(compareByNumber),
    },
  };
}

function markdownItems(items) {
  if (items.length === 0) return "_None._";
  return items
    .map((item) => {
      const staleRequests = item.reviewState?.staleRequests ?? [];
      const suffixes = [];
      if (staleRequests.length > 0) {
        suffixes.push(
          `stale review request: ${staleRequests.join(", ")} (reconfirm live state)`,
        );
      }
      if (item.closingPullRequests?.length > 0) {
        suffixes.push(
          `open closing PR${item.closingPullRequests.length === 1 ? "" : "s"}: ${item.closingPullRequests.map((number) => `#${number}`).join(", ")}`,
        );
      }
      const suffix = suffixes.length === 0 ? "" : `: ${suffixes.join("; ")}`;
      return `- [#${item.number}](${item.url}) ${item.title}${suffix}`;
    })
    .join("\n");
}

export function renderMarkdown(report) {
  const eligibleLabels = eligibleIssueLabels(
    report.selection?.eligibleIssueLabels,
    "report.selection.eligibleIssueLabels",
  );
  const lines = [
    `# ${report.repository} contribution report`,
    "",
    `Open issues: ${report.totals.openIssues}; unclaimed candidates: ${report.totals.candidateIssues}.`,
    `Open PRs: ${report.totals.openPullRequests}; reviewable candidates: ${report.totals.reviewablePullRequests}.`,
    report.selection?.reviewEpoch
      ? `Review epoch cutoff: ${report.selection.reviewEpoch.cutoff}; frozen candidates: ${report.selection.reviewEpoch.candidates.length}/${report.selection.reviewEpoch.candidateCount}; deferred to a later epoch: ${report.selection.reviewEpoch.deferred.length}.`
      : "Review epoch: unavailable.",
    "",
    `## Priority 0: issues the maintainers labelled ${WANTED_LABEL}, unclaimed, with no open closing PR`,
    "",
    markdownItems(report.wantedIssues ?? []),
    "",
    "## Priority 1: other unclaimed issue candidates with no open closing PR",
    "",
    markdownItems(
      report.candidateIssues.filter(
        (issue) => !issue.labels.some(isWantedLabel),
      ),
    ),
    "",
    "## Priority 2: pull requests with no current-head review",
    "",
    markdownItems(report.reviewablePullRequests),
    "",
    "## Your own pull requests with no current-head review",
    "",
    "Reviewing your own pull request earns nothing.",
    "",
    markdownItems(report.filtered.ownPullRequests),
    "",
    "## Issues already represented by an open pull request",
    "",
    markdownItems(report.filtered.issuesWithOpenPullRequests),
    "",
    "## Open issues awaiting maintainer triage",
    "",
    markdownItems(report.filtered.untriagedIssues),
    "",
    "## Disclosure and evidence gaps",
    "",
  ];

  if (
    report.audits.skipped &&
    (report.audits.skipped.issues.length ||
      report.audits.skipped.pullRequests.length)
  ) {
    lines.push(
      `Activity audit skipped for ${report.audits.skipped.issues.length} issue(s) and ${report.audits.skipped.pullRequests.length} PR(s) already excluded by listing metadata. Their history was not checked.`,
      "",
    );
  }
  const gaps = [];
  for (const issue of report.audits.issueComments) {
    gaps.push(
      `- Issue [#${issue.number}](${issue.url}): ${issue.missingModelDisclosures.length} claim or AI-provenance comment(s) lack exact provider/model disclosure.`,
    );
  }
  for (const pull of report.audits.pullRequests) {
    const details = [];
    if (pull.bodyProviderModel === null && !pull.bodyHumanOnly) {
      details.push("PR body lacks exact provider/model disclosure");
    }
    if (pull.missingModelDisclosures?.length > 0) {
      details.push(
        `${pull.missingModelDisclosures.length} claim or AI-provenance comment(s) lack disclosure`,
      );
    }
    const evidenceGaps = pull.evidence.findings
      .filter((finding) => finding.status !== "ok")
      .map((finding) => `${finding.id}=${finding.status}`);
    if (evidenceGaps.length > 0) {
      details.push(`evidence ${evidenceGaps.join(", ")}`);
    }
    if (details.length > 0) {
      gaps.push(`- PR [#${pull.number}](${pull.url}): ${details.join("; ")}.`);
    }
  }
  lines.push(gaps.length > 0 ? gaps.join("\n") : "_No audited gaps._");
  lines.push(
    "",
    `_Read-only heuristic report: recommended issue labels: ${eligibleLabels.join(", ")}; labels do not gate otherwise unblocked work. Claim comments expire after ${CLAIM_RECENCY_DAYS} days and count only from repository owners, members, or collaborators unless durable repository state remains; active GitHub review requests persist until cleared. Verify live Project state and newest comments before claiming._`,
    "",
  );
  return lines.join("\n");
}

export function parseCliArguments(
  args,
  defaultRepository = readProjectSelectionPolicy().repositoryId,
) {
  if (!REPOSITORY_RE.test(defaultRepository)) {
    throw new TypeError("default repository must use the owner/name form");
  }
  const options = {
    repo: defaultRepository,
    json: false,
    help: false,
  };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--json") {
      options.json = true;
    } else if (argument === "--check-submission") {
      options.checkSubmission = true;
    } else if (argument === "--epoch-only") {
      options.epochOnly = true;
    } else if (argument === "--help" || argument === "-h") {
      options.help = true;
    } else if (argument === "--repo") {
      index += 1;
      if (index >= args.length) {
        throw new TypeError("--repo requires an owner/name value");
      }
      options.repo = args[index];
    } else if (argument.startsWith("--repo=")) {
      options.repo = argument.slice("--repo=".length);
    } else if (argument === "--recheck-pr") {
      index += 1;
      if (index >= args.length) {
        throw new TypeError("--recheck-pr requires a pull request number");
      }
      options.recheckPr = Number(args[index]);
    } else if (argument.startsWith("--recheck-pr=")) {
      options.recheckPr = Number(argument.slice("--recheck-pr=".length));
    } else if (argument === "--expected-head") {
      index += 1;
      if (index >= args.length) {
        throw new TypeError("--expected-head requires a full commit SHA");
      }
      options.expectedHead = args[index];
    } else if (argument.startsWith("--expected-head=")) {
      options.expectedHead = argument.slice("--expected-head=".length);
    } else if (argument === "--complete-epoch") {
      index += 1;
      if (index >= args.length) {
        throw new TypeError("--complete-epoch requires a JSON file path");
      }
      options.completeEpochPath = args[index];
    } else if (argument.startsWith("--complete-epoch=")) {
      options.completeEpochPath = argument.slice("--complete-epoch=".length);
    } else if (argument === "--dispositions") {
      index += 1;
      if (index >= args.length) {
        throw new TypeError("--dispositions requires a JSON file path");
      }
      options.dispositionsPath = args[index];
    } else if (argument.startsWith("--dispositions=")) {
      options.dispositionsPath = argument.slice("--dispositions=".length);
    } else {
      throw new TypeError(`Unknown argument: ${argument}`);
    }
  }
  if (!REPOSITORY_RE.test(options.repo)) {
    throw new TypeError("--repo must use the owner/name form");
  }
  if (options.recheckPr !== undefined) {
    if (!Number.isInteger(options.recheckPr) || options.recheckPr < 1) {
      throw new TypeError("--recheck-pr must be a positive integer");
    }
    if (
      typeof options.expectedHead !== "string" ||
      !FULL_COMMIT_RE.test(options.expectedHead)
    ) {
      throw new TypeError(
        "--expected-head must be a full commit SHA when rechecking a PR",
      );
    }
  } else if (options.expectedHead !== undefined) {
    throw new TypeError("--expected-head requires --recheck-pr");
  }
  const completionRequested =
    options.completeEpochPath !== undefined ||
    options.dispositionsPath !== undefined;
  if (
    options.checkSubmission &&
    (options.repo !== defaultRepository || options.help || options.epochOnly ||
      completionRequested || options.recheckPr !== undefined)
  ) {
    throw new TypeError("--check-submission only checks this skill's repository and runs alone");
  }
  if (completionRequested) {
    if (
      typeof options.completeEpochPath !== "string" ||
      options.completeEpochPath.trim() === "" ||
      typeof options.dispositionsPath !== "string" ||
      options.dispositionsPath.trim() === ""
    ) {
      throw new TypeError(
        "--complete-epoch and --dispositions must be provided together",
      );
    }
    if (options.recheckPr !== undefined) {
      throw new TypeError(
        "--complete-epoch cannot be combined with --recheck-pr",
      );
    }
  }
  if (
    options.epochOnly === true &&
    (options.json || completionRequested || options.recheckPr !== undefined)
  ) {
    throw new TypeError(
      "--epoch-only cannot be combined with another output operation",
    );
  }
  return options;
}

export function usage() {
  return `Usage: node scripts/live-report.mjs [options]

Read and paginate open GitHub issues and pull requests without changing them.

Options:
  --repo <owner/name>  Repository to inspect (default: this skill's project)
  --json               Print stable machine-readable JSON
  --check-submission   Check the limit of 50 open PRs, including drafts, before new work
  --epoch-only         Print only the finite review epoch JSON
  --recheck-pr <n>     GET one live PR head before publishing a review
  --expected-head <sha>  Frozen epoch head required by --recheck-pr
  --complete-epoch <path>  Validate a saved report or epoch JSON file
  --dispositions <path>  Terminal disposition JSON required for completion
  --help, -h           Show this help
`;
}

/** Repeats one complete read when GitHub changes its open-item inventory mid-snapshot. */
export function retryChangedLiveInventory(
  collect,
  onRetry = () => {},
  createCommandBudget = createGhCommandBudget,
) {
  for (let attempt = 1; attempt <= MAX_LIVE_INVENTORY_ATTEMPTS; attempt += 1) {
    const commandBudget = createCommandBudget();
    try {
      return collect({ attempt, commandBudget });
    } catch (cause) {
      if (!(cause instanceof LiveInventoryChangedError)) throw cause;
      if (attempt === MAX_LIVE_INVENTORY_ATTEMPTS) {
        throw new LiveInventoryChangedError(
          `Open GitHub inventory changed while collecting the live report after ${MAX_LIVE_INVENTORY_ATTEMPTS} attempts`,
          { cause },
        );
      }
      onRetry({ attempt, cause });
    }
  }
  throw new Error("unreachable live inventory retry state");
}

export function main(args = process.argv.slice(2)) {
  const selectionPolicy = readProjectSelectionPolicy();
  const options = parseCliArguments(args, selectionPolicy.repositoryId);
  if (options.help) {
    process.stdout.write(usage());
    return;
  }
  if (options.completeEpochPath !== undefined) {
    const epoch = reviewEpochFromFile(options.completeEpochPath);
    const dispositions = readBoundedJsonFile(
      options.dispositionsPath,
      "review epoch dispositions",
    );
    const result = completeReviewEpoch(epoch, dispositions);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.complete) process.exitCode = 2;
    return;
  }
  if (options.recheckPr !== undefined) {
    authorizeSkill();
    const commandBudget = createGhCommandBudget();
    const result = recheckLivePullHead(
      options.repo,
      {
        number: options.recheckPr,
        headSha: options.expectedHead,
      },
      commandBudget.run,
    );
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.publishable) process.exitCode = 2;
    return;
  }
  const authenticatedIdentity = readGhAuthenticatedIdentity();
  const liveReportLock = acquireLiveReportLock(authenticatedIdentity);
  let discoveryFailed = true;
  try {
    if (options.checkSubmission) {
      const result = checkSubmission(
        selectionPolicy.repositoryId,
        authenticatedIdentity,
        createGhCommandBudget(liveReportLock.spawn).run,
      );
      process.stdout.write(`${JSON.stringify(result)}\n`);
      if (!result.canOpen) {
        process.stderr.write(
          `[Slop] Stop. At least ${AUTHOR_OPEN_LIMIT} of your PRs are open in ${result.repository} and no team access was verified. Prior merges do not raise the limit. Update related work in place. The count alone costs no Points.\n`,
        );
        process.exitCode = 2;
      }
      discoveryFailed = false;
      return;
    }
    let rateLimits = { preflight: true };
    const { report } = retryChangedLiveInventory(
      ({ commandBudget }) => {
        const boundedRead = (endpoint) => {
          return readGhPages(endpoint, commandBudget.run);
        };
        const loadActivity = (inventory) => {
          const openActivity = readGhOpenActivity(
            options.repo,
            commandBudget.run,
            rateLimits,
            inventory,
          );
          rateLimits = openActivity.rateLimits;
          const limits = asRecord(
            openActivity.rateLimits,
            "GitHub rate limits",
          );
          process.stderr.write(
            `[Slop] GitHub budgets: GraphQL ${limits.graphqlRemaining}/${limits.graphqlLimit} (${limits.graphqlBudgetSource}); REST ${limits.restRemaining}/${limits.restLimit}; Search ${limits.searchRemaining}/${limits.searchLimit}; activity source ${openActivity.source}\n`,
          );
          return openActivity;
        };
        return {
          report: collectLiveReport(
            options.repo,
            boundedRead,
            new Date(),
            ({ phase, current, total }) => {
              if (current === 0 || current === total || current % 10 === 0) {
                process.stderr.write(
                  `[Slop] scanning ${phase}: ${current}/${total} (${commandBudget.count} bounded GitHub commands)\n`,
                );
              }
            },
            loadActivity,
            selectionPolicy.eligibleIssueLabels,
            authenticatedIdentity.login,
          ),
        };
      },
      ({ attempt }) =>
        process.stderr.write(
          `[Slop] open-item inventory changed during snapshot attempt ${attempt}; retrying one complete read\n`,
        ),
      () => createGhCommandBudget(liveReportLock.spawn),
    );
    process.stdout.write(
      options.epochOnly
        ? `${JSON.stringify(report.selection.reviewEpoch, null, 2)}\n`
        : options.json
          ? `${JSON.stringify(report, null, 2)}\n`
          : renderMarkdown(report),
    );
    discoveryFailed = false;
  } finally {
    cleanupPreservingFailure(
      () => liveReportLock.release(),
      discoveryFailed,
      "Slop live report lock release",
    );
  }
}

const invokedDirectly =
  typeof process.argv[1] === "string" &&
  existsSync(process.argv[1]) &&
  realpathSync(fileURLToPath(import.meta.url)) ===
    realpathSync(process.argv[1]);

if (invokedDirectly) {
  const directArguments = process.argv.slice(2);
  if (directArguments[0] === LIVE_REPORT_LOCKED_GH_ARGUMENT) {
    runLockedGhCommand(...directArguments.slice(1)).catch((error) => {
      // error-policy:J1 The internal process boundary fails the owning report.
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Slop locked GitHub command failed: ${message}\n`);
      process.exitCode = 1;
    });
  } else {
    try {
      main(directArguments);
    } catch (error) {
      // error-policy:J1 The CLI boundary turns a failed read/audit into a non-zero exit.
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof LiveReportLockContentionError) {
        process.stderr.write(`Slop live report deferred: ${message}\n`);
        process.exitCode = 2;
      } else {
        process.stderr.write(`Slop live report failed: ${message}\n`);
        process.exitCode = 1;
      }
    }
  }
}
