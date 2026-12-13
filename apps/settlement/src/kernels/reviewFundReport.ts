// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/settlement/reviewFund.md, "Every qualifying outside pull request decision earns the same fixed flat fee regardless of verdict"; spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"; spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"; spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read"
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { Schema } from "effect";
import { formatBaseUnits, parseBaseUnits } from "./amounts.ts";
import { feeMonthOf, parsePeriod, periodEndSeconds, periodStartSeconds } from "./calendar.ts";
import { poolFeeBase } from "./fees.ts";
import { isChain, isNetworkKey, maxBaseUnitsForChain } from "./networks.ts";

const encoder = new TextEncoder();
const maxReceiptPages = 1000;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const sha256Pattern = /^[0-9a-f]{64}$/u;
const githubIdPattern = /^[1-9][0-9]{0,19}$/u;

const canonicalGithubId = (id: string): boolean => githubIdPattern.test(id) && Number.isSafeInteger(Number(id));

const ReviewFundReceiptStatusSchema = Schema.Literals(["paid", "stopped_at_maintainer_cap", "stopped_at_fund_budget", "excluded"]);
const ReviewFundPayoutRailStateSchema = Schema.Literals(["pending-reservation", "reserved", "paid"]);

const ReviewFundMetadataSchema = Schema.Struct({
  fundId: Schema.String,
  projectId: Schema.String,
  sponsorName: Schema.String,
  network: Schema.String,
  chain: Schema.String,
  vault: Schema.String,
  assetAddress: Schema.String,
  assetDecimals: Schema.Number,
  createdAt: Schema.String,
});

const ReviewFundTermsSchema = Schema.Struct({
  sequence: Schema.Number,
  feePerDecisionBase: Schema.String,
  maintainerCapBase: Schema.String,
  monthlyBudgetBase: Schema.String,
  effectiveFromPeriod: Schema.String,
  createdAt: Schema.String,
});

const ReviewFundMonthSummarySchema = Schema.Struct({
  period: Schema.String,
  feePerDecisionBase: Schema.String,
  maintainerCapBase: Schema.String,
  monthlyBudgetBase: Schema.String,
  totalPaidBase: Schema.String,
  countedDecisions: Schema.Number,
  paidDecisions: Schema.Number,
  cappedDecisions: Schema.Number,
  budgetStoppedDecisions: Schema.Number,
  excludedDecisions: Schema.Number,
  decisionsSha256: Schema.String,
  reportSha256: Schema.String,
  settledAt: Schema.String,
});

const ProjectReviewFundsSchema = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  projectId: Schema.String,
  funds: Schema.Array(Schema.Struct({
    fund: ReviewFundMetadataSchema,
    currentTerms: Schema.NullOr(ReviewFundTermsSchema),
    months: Schema.Array(ReviewFundMonthSummarySchema),
  })),
});

const ReviewFundReceiptSchema = Schema.Struct({
  sequence: Schema.Number,
  repository: Schema.String,
  pullNumber: Schema.Number,
  outcome: Schema.Literals(["merged", "closed"]),
  decidedAt: Schema.String,
  authorLogin: Schema.String,
  deciderGithubId: Schema.String,
  deciderLogin: Schema.String,
  status: ReviewFundReceiptStatusSchema,
  amountBase: Schema.String,
  receiptSha256: Schema.String,
});

const ReviewFundPayoutSchema = Schema.Struct({
  githubUserId: Schema.String,
  githubLogin: Schema.String,
  decisions: Schema.Number,
  paidDecisions: Schema.Number,
  grossBase: Schema.String,
  feeBase: Schema.String,
  netBase: Schema.String,
  sourceDigest: Schema.String,
  state: ReviewFundPayoutRailStateSchema,
  paidTransaction: Schema.NullOr(Schema.String),
});

const ReviewFundCountsSchema = Schema.Struct({
  counted: Schema.Number,
  paid: Schema.Number,
  stoppedAtMaintainerCap: Schema.Number,
  stoppedAtFundBudget: Schema.Number,
  excluded: Schema.Number,
});

const ReviewFundGivingReportSchema = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  fund: ReviewFundMetadataSchema,
  period: Schema.String,
  termsSequence: Schema.Number,
  feePerDecisionBase: Schema.String,
  maintainerCapBase: Schema.String,
  monthlyBudgetBase: Schema.String,
  totalPaidBase: Schema.String,
  counts: ReviewFundCountsSchema,
  decisionsSha256: Schema.String,
  reportSha256: Schema.String,
  settledAt: Schema.String,
  receipts: Schema.Array(ReviewFundReceiptSchema),
  nextAfter: Schema.NullOr(Schema.Number),
  payouts: Schema.Array(ReviewFundPayoutSchema),
});

const ReviewFundDecisionReceiptSchema = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  fund: ReviewFundMetadataSchema,
  period: Schema.String,
  reportSha256: Schema.String,
  receipt: ReviewFundReceiptSchema,
});

export type ProjectReviewFundsPayload = typeof ProjectReviewFundsSchema.Type;
export type ReviewFundMetadataPayload = typeof ReviewFundMetadataSchema.Type;
export type ReviewFundReceiptPayload = typeof ReviewFundReceiptSchema.Type;
export type ReviewFundPayoutPayload = typeof ReviewFundPayoutSchema.Type;
export type ReviewFundGivingReportPayload = typeof ReviewFundGivingReportSchema.Type;
export type ReviewFundDecisionReceiptPayload = typeof ReviewFundDecisionReceiptSchema.Type;

export interface GivingReportChecks {
  readonly receiptHashes: boolean;
  readonly reportHash: boolean;
  readonly sequenceAndUniqueness: boolean;
  readonly noOwnPr: boolean;
  readonly verdictIndependence: boolean;
  readonly maintainerCap: boolean;
  readonly monthlyBudget: boolean;
  readonly conservation: boolean;
  readonly payouts: boolean;
}

export interface VerifiedGivingReport {
  readonly ok: boolean;
  readonly report: ReviewFundGivingReportPayload;
  readonly checks: GivingReportChecks;
  readonly violations: readonly string[];
}

export interface VerifiedDecisionReceipt {
  readonly ok: boolean;
  readonly receipt: ReviewFundDecisionReceiptPayload;
  readonly expectedSha256: string;
  readonly violations: readonly string[];
}

function sha256Hex(text: string): string {
  return bytesToHex(sha256(encoder.encode(text)));
}

function decidedInPeriod(periodText: string, decidedAt: string): boolean {
  const period = parsePeriod(periodText);
  const millis = Date.parse(decidedAt);
  return period !== undefined
    && Number.isFinite(millis)
    && new Date(millis).toISOString() === decidedAt
    && millis >= periodStartSeconds(period) * 1000
    && millis < periodEndSeconds(period) * 1000;
}

function settledAfterPeriod(periodText: string, settledAt: string): boolean {
  const period = parsePeriod(periodText);
  const millis = Date.parse(settledAt);
  return period !== undefined
    && Number.isFinite(millis)
    && new Date(millis).toISOString() === settledAt
    && millis >= periodEndSeconds(period) * 1000;
}

function settlementOrderBefore(left: ReviewFundReceiptPayload, right: ReviewFundReceiptPayload): boolean {
  const leftAt = Date.parse(left.decidedAt);
  const rightAt = Date.parse(right.decidedAt);
  if (leftAt !== rightAt) return leftAt < rightAt;
  if (left.repository !== right.repository) return left.repository < right.repository;
  return left.pullNumber < right.pullNumber;
}

/** @throws {RangeError} */
export function reviewFundsListPath(projectId: string): string {
  if (!slugPattern.test(projectId)) throw new RangeError(`Invalid project id "${projectId}"`);
  return `/api/v1/payments/projects/${projectId}/review-funds`;
}

/** @throws {RangeError} */
export function reviewFundReportPath(projectId: string, fundId: string, period: string, after?: number): string {
  if (!slugPattern.test(projectId)) throw new RangeError(`Invalid project id "${projectId}"`);
  if (!slugPattern.test(fundId)) throw new RangeError(`Invalid review fund id "${fundId}"`);
  if (parsePeriod(period) === undefined) throw new RangeError(`Invalid month "${period}"`);
  const base = `/api/v1/payments/projects/${projectId}/review-funds/${fundId}/months/${period}`;
  if (after === undefined || after <= 0) return base;
  return `${base}?after=${String(after)}&limit=100`;
}

/** @throws {RangeError} */
export function reviewFundReceiptPath(projectId: string, fundId: string, period: string, sequence: number): string {
  if (!slugPattern.test(projectId)) throw new RangeError(`Invalid project id "${projectId}"`);
  if (!slugPattern.test(fundId)) throw new RangeError(`Invalid review fund id "${fundId}"`);
  if (parsePeriod(period) === undefined) throw new RangeError(`Invalid month "${period}"`);
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new RangeError(`Invalid sequence "${String(sequence)}"`);
  return `/api/v1/payments/projects/${projectId}/review-funds/${fundId}/months/${period}/receipts/${String(sequence)}`;
}

/** @throws {RangeError} */
export function parseProjectReviewFunds(
  raw: unknown,
  expected?: { readonly projectId?: string },
): ProjectReviewFundsPayload {
  const parsed = Schema.decodeUnknownSync(ProjectReviewFundsSchema)(raw);
  if (expected?.projectId !== undefined && parsed.projectId !== expected.projectId) {
    throw new RangeError(`Project review funds response projectId "${parsed.projectId}" does not match requested "${expected.projectId}"`);
  }
  for (const entry of parsed.funds) {
    if (entry.fund.projectId !== parsed.projectId) {
      throw new RangeError(`Review fund "${entry.fund.fundId}" projectId "${entry.fund.projectId}" does not match project "${parsed.projectId}"`);
    }
  }
  return parsed;
}

export function parseGivingReportPage(raw: unknown): ReviewFundGivingReportPayload {
  return Schema.decodeUnknownSync(ReviewFundGivingReportSchema)(raw);
}

export function parseDecisionReceipt(raw: unknown): ReviewFundDecisionReceiptPayload {
  return Schema.decodeUnknownSync(ReviewFundDecisionReceiptSchema)(raw);
}

export function computeReceiptSha256(fund: ReviewFundMetadataPayload, period: string, receipt: ReviewFundReceiptPayload): string {
  return sha256Hex(JSON.stringify({
    schemaVersion: "1",
    fundId: fund.fundId,
    projectId: fund.projectId,
    sponsorName: fund.sponsorName,
    period,
    sequence: receipt.sequence,
    repository: receipt.repository,
    pullNumber: receipt.pullNumber,
    outcome: receipt.outcome,
    decidedAt: receipt.decidedAt,
    authorLogin: receipt.authorLogin,
    deciderGithubId: receipt.deciderGithubId,
    deciderLogin: receipt.deciderLogin,
    status: receipt.status,
    amountBase: receipt.amountBase,
    network: fund.network,
    assetAddress: fund.assetAddress,
    assetDecimals: fund.assetDecimals,
  }));
}

export function computeReportSha256(report: ReviewFundGivingReportPayload): string {
  return sha256Hex(JSON.stringify({
    schemaVersion: "1",
    fundId: report.fund.fundId,
    projectId: report.fund.projectId,
    period: report.period,
    termsSequence: report.termsSequence,
    feePerDecisionBase: report.feePerDecisionBase,
    maintainerCapBase: report.maintainerCapBase,
    monthlyBudgetBase: report.monthlyBudgetBase,
    totalPaidBase: report.totalPaidBase,
    decisionsSha256: report.decisionsSha256,
    receipts: report.receipts.map((entry) => entry.receiptSha256),
  }));
}

export function computePayoutSourceDigest(fundId: string, period: string, githubUserId: string, grossBase: string, reportSha256: string): string {
  return sha256Hex(`slop-review-fund-payout-v1\n${fundId}\n${period}\n${githubUserId}\n${grossBase}\n${reportSha256}`);
}

export async function walkGivingReport(input: {
  readonly projectId: string;
  readonly fundId: string;
  readonly period: string;
  readonly read: (pathname: string) => Promise<unknown>;
}): Promise<ReviewFundGivingReportPayload> {
  const first = parseGivingReportPage(await input.read(reviewFundReportPath(input.projectId, input.fundId, input.period)));
  if (first.nextAfter === null) return first;
  const receipts: ReviewFundReceiptPayload[] = [...first.receipts];
  let cursor: number | null = first.nextAfter;
  let pages = 1;
  while (cursor !== null) {
    pages += 1;
    if (pages > maxReceiptPages) throw new RangeError(`Giving report exceeded ${String(maxReceiptPages)} receipt pages`);
    const page = parseGivingReportPage(await input.read(reviewFundReportPath(input.projectId, input.fundId, input.period, cursor)));
    if (
      page.fund.projectId !== first.fund.projectId
      || page.fund.fundId !== first.fund.fundId
      || page.period !== first.period
      || page.reportSha256 !== first.reportSha256
      || page.termsSequence !== first.termsSequence
      || page.totalPaidBase !== first.totalPaidBase
    ) {
      throw new RangeError("Giving report changed across receipt pages");
    }
    if (page.nextAfter !== null && page.nextAfter <= cursor) {
      throw new RangeError("Giving report receipt pagination did not advance");
    }
    receipts.push(...page.receipts);
    cursor = page.nextAfter;
  }
  return { ...first, receipts, nextAfter: null };
}

export function verifyDecisionReceipt(
  payload: ReviewFundDecisionReceiptPayload,
  expected?: {
    readonly projectId?: string;
    readonly fundId?: string;
    readonly period?: string;
    readonly sequence?: number;
  },
): VerifiedDecisionReceipt {
  const violations: string[] = [];
  if (expected?.projectId !== undefined && payload.fund.projectId !== expected.projectId) {
    violations.push(`Receipt projectId "${payload.fund.projectId}" does not match requested "${expected.projectId}"`);
  }
  if (expected?.fundId !== undefined && payload.fund.fundId !== expected.fundId) {
    violations.push(`Receipt fundId "${payload.fund.fundId}" does not match requested "${expected.fundId}"`);
  }
  if (expected?.period !== undefined && payload.period !== expected.period) {
    violations.push(`Receipt period "${payload.period}" does not match requested "${expected.period}"`);
  }
  if (expected?.sequence !== undefined && payload.receipt.sequence !== expected.sequence) {
    violations.push(`Receipt sequence ${String(payload.receipt.sequence)} does not match requested ${String(expected.sequence)}`);
  }
  const expectedSha256 = computeReceiptSha256(payload.fund, payload.period, payload.receipt);
  if (payload.receipt.receiptSha256 !== expectedSha256) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} hash mismatch: expected ${expectedSha256}, got ${payload.receipt.receiptSha256}`);
  }
  if (!sha256Pattern.test(payload.reportSha256)) {
    violations.push("Report SHA-256 is not a 64-character lowercase hex digest");
  }
  if (!canonicalGithubId(payload.receipt.deciderGithubId)) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} deciderGithubId "${payload.receipt.deciderGithubId}" is not a canonical GitHub id`);
  }
  if (payload.receipt.authorLogin.toLowerCase() === payload.receipt.deciderLogin.toLowerCase()) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} is a self-decision by ${payload.receipt.deciderLogin}`);
  }
  if (!decidedInPeriod(payload.period, payload.receipt.decidedAt)) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} was not decided in ${payload.period}: ${payload.receipt.decidedAt}`);
  }
  const amount = parseBaseUnits(payload.receipt.amountBase);
  if (amount === undefined) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} has invalid amountBase`);
  } else if (payload.receipt.status === "paid" && amount === 0n) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} is paid with zero amount`);
  } else if (payload.receipt.status !== "paid" && amount !== 0n) {
    violations.push(`Receipt #${String(payload.receipt.sequence)} is ${payload.receipt.status} with non-zero amount`);
  }
  return { ok: violations.length === 0, receipt: payload, expectedSha256, violations };
}

function checkGivingReportIdentity(
  report: ReviewFundGivingReportPayload,
  expected: { readonly projectId?: string; readonly fundId?: string; readonly period?: string } | undefined,
  violations: string[],
): boolean {
  if (expected === undefined) return true;
  let ok = true;
  if (expected.projectId !== undefined && report.fund.projectId !== expected.projectId) {
    violations.push(`Report projectId "${report.fund.projectId}" does not match requested "${expected.projectId}"`);
    ok = false;
  }
  if (expected.fundId !== undefined && report.fund.fundId !== expected.fundId) {
    violations.push(`Report fundId "${report.fund.fundId}" does not match requested "${expected.fundId}"`);
    ok = false;
  }
  if (expected.period !== undefined && report.period !== expected.period) {
    violations.push(`Report period "${report.period}" does not match requested "${expected.period}"`);
    ok = false;
  }
  return ok;
}

export function verifyGivingReport(
  report: ReviewFundGivingReportPayload,
  expected?: {
    readonly projectId?: string;
    readonly fundId?: string;
    readonly period?: string;
  },
): VerifiedGivingReport {
  const violations: string[] = [];
  let receiptHashes = true;
  let reportHash = checkGivingReportIdentity(report, expected, violations);
  let sequenceAndUniqueness = true;
  let noOwnPr = true;
  let verdictIndependence = true;
  let maintainerCap = true;
  let monthlyBudget = true;
  let conservation = true;
  let payoutsOk = true;

  if (!Number.isInteger(report.fund.assetDecimals) || report.fund.assetDecimals < 0 || report.fund.assetDecimals > 36) {
    violations.push(`Invalid assetDecimals ${String(report.fund.assetDecimals)}`);
    conservation = false;
  }
  if (!Number.isInteger(report.termsSequence) || report.termsSequence < 1) {
    violations.push(`Invalid termsSequence ${String(report.termsSequence)}`);
    reportHash = false;
  }
  const period = parsePeriod(report.period);
  if (period === undefined) {
    violations.push(`Invalid report period "${report.period}"`);
    sequenceAndUniqueness = false;
  } else if (!settledAfterPeriod(report.period, report.settledAt)) {
    violations.push(`Report settledAt "${report.settledAt}" is not a canonical instant at or after the end of ${report.period}`);
    sequenceAndUniqueness = false;
  }
  if (!isNetworkKey(report.fund.network) || !isChain(report.fund.chain)) {
    violations.push(`Unsupported network/chain ${report.fund.network}/${report.fund.chain}`);
    conservation = false;
  }
  const maximum = isChain(report.fund.chain) ? maxBaseUnitsForChain(report.fund.chain) : undefined;
  const fee = parseBaseUnits(report.feePerDecisionBase, maximum);
  const cap = parseBaseUnits(report.maintainerCapBase, maximum);
  const budget = parseBaseUnits(report.monthlyBudgetBase, maximum);
  const totalPaid = parseBaseUnits(report.totalPaidBase, maximum);
  if (fee === undefined || cap === undefined || budget === undefined || totalPaid === undefined) {
    violations.push("Report contains invalid base-unit amounts");
    conservation = false;
  }

  if (report.nextAfter !== null) {
    violations.push("Report is incomplete (nextAfter is non-null)");
    sequenceAndUniqueness = false;
  }

  const seenPulls = new Set<string>();
  const paidByDecider = new Map<string, bigint>();
  const decisionsByDecider = new Map<string, number>();
  const paidDecisionsByDecider = new Map<string, number>();
  let receiptSum = 0n;
  let paidCount = 0;
  let cappedCount = 0;
  let budgetCount = 0;
  let excludedCount = 0;

  let previousReceipt: ReviewFundReceiptPayload | undefined;
  for (const [index, receipt] of report.receipts.entries()) {
    const expectedSeq = index + 1;
    if (receipt.sequence !== expectedSeq) {
      sequenceAndUniqueness = false;
      violations.push(`Expected receipt sequence ${String(expectedSeq)}, got ${String(receipt.sequence)}`);
    }
    if (previousReceipt !== undefined && settlementOrderBefore(receipt, previousReceipt)) {
      sequenceAndUniqueness = false;
      violations.push(`Receipt #${String(receipt.sequence)} is out of settlement order after receipt #${String(previousReceipt.sequence)}`);
    }
    previousReceipt = receipt;
    const pullKey = `${receipt.repository.toLowerCase()}#${String(receipt.pullNumber)}`;
    if (seenPulls.has(pullKey)) {
      sequenceAndUniqueness = false;
      violations.push(`Duplicate receipt for ${pullKey}`);
    }
    seenPulls.add(pullKey);

    if (!canonicalGithubId(receipt.deciderGithubId)) {
      maintainerCap = false;
      violations.push(`Receipt #${String(receipt.sequence)} deciderGithubId "${receipt.deciderGithubId}" is not a canonical GitHub id`);
    }

    const decidedAt = Date.parse(receipt.decidedAt);
    if (
      period !== undefined
      && (!Number.isFinite(decidedAt)
        || new Date(decidedAt).toISOString().slice(0, 7) !== report.period)
    ) {
      sequenceAndUniqueness = false;
      violations.push(`Receipt #${String(receipt.sequence)} decidedAt "${receipt.decidedAt}" is outside report period "${report.period}"`);
    }

    if (receipt.authorLogin.toLowerCase() === receipt.deciderLogin.toLowerCase()) {
      noOwnPr = false;
      violations.push(`Own-PR receipt #${String(receipt.sequence)} for ${receipt.deciderLogin}`);
    }

    const expectedReceiptHash = computeReceiptSha256(report.fund, report.period, receipt);
    if (receipt.receiptSha256 !== expectedReceiptHash) {
      receiptHashes = false;
      violations.push(`Receipt #${String(receipt.sequence)} SHA-256 mismatch`);
    }

    const amount = parseBaseUnits(receipt.amountBase, maximum);
    if (amount === undefined) {
      verdictIndependence = false;
      conservation = false;
      violations.push(`Receipt #${String(receipt.sequence)} has invalid amountBase`);
      continue;
    }

    decisionsByDecider.set(receipt.deciderGithubId, (decisionsByDecider.get(receipt.deciderGithubId) ?? 0) + 1);
    receiptSum += amount;

    if (receipt.status === "paid") {
      paidCount += 1;
      paidDecisionsByDecider.set(receipt.deciderGithubId, (paidDecisionsByDecider.get(receipt.deciderGithubId) ?? 0) + 1);
      paidByDecider.set(receipt.deciderGithubId, (paidByDecider.get(receipt.deciderGithubId) ?? 0n) + amount);
      if (fee !== undefined && amount !== fee) {
        verdictIndependence = false;
        violations.push(`Paid receipt #${String(receipt.sequence)} (${receipt.outcome}) paid ${receipt.amountBase} instead of flat fee ${report.feePerDecisionBase}`);
      }
    } else {
      if (receipt.status === "stopped_at_maintainer_cap") cappedCount += 1;
      else if (receipt.status === "stopped_at_fund_budget") budgetCount += 1;
      else excludedCount += 1;
      if (amount !== 0n) {
        verdictIndependence = false;
        violations.push(`Unpaid receipt #${String(receipt.sequence)} (${receipt.status}) has non-zero amount ${receipt.amountBase}`);
      }
    }
  }

  const expectedReportHash = computeReportSha256(report);
  if (report.reportSha256 !== expectedReportHash) {
    reportHash = false;
    violations.push(`Report SHA-256 mismatch: expected ${expectedReportHash}, got ${report.reportSha256}`);
  }

  if (cap !== undefined) {
    for (const [decider, sum] of paidByDecider) {
      if (sum > cap) {
        maintainerCap = false;
        violations.push(`Maintainer ${decider} paid ${sum.toString()} exceeds maintainer cap ${cap.toString()}`);
      }
    }
  }

  if (budget !== undefined && totalPaid !== undefined && totalPaid > budget) {
    monthlyBudget = false;
    violations.push(`Total paid ${totalPaid.toString()} exceeds monthly budget ${budget.toString()}`);
  }

  if (
    report.counts.counted !== report.receipts.length
    || report.counts.paid !== paidCount
    || report.counts.stoppedAtMaintainerCap !== cappedCount
    || report.counts.stoppedAtFundBudget !== budgetCount
    || report.counts.excluded !== excludedCount
  ) {
    conservation = false;
    violations.push("Report counts do not match receipt statuses");
  }

  if (totalPaid !== undefined && receiptSum !== totalPaid) {
    conservation = false;
    violations.push(`Receipt sum ${receiptSum.toString()} does not equal totalPaidBase ${totalPaid.toString()}`);
  }

  let payoutGrossSum = 0n;
  const seenPayoutActors = new Set<string>();
  for (const payout of report.payouts) {
    if (!canonicalGithubId(payout.githubUserId)) {
      payoutsOk = false;
      violations.push(`Payout githubUserId "${payout.githubUserId}" is not a canonical GitHub id`);
    }
    if (seenPayoutActors.has(payout.githubUserId)) {
      payoutsOk = false;
      violations.push(`Duplicate payout row for maintainer ${payout.githubUserId}`);
    }
    seenPayoutActors.add(payout.githubUserId);
    const gross = parseBaseUnits(payout.grossBase, maximum);
    const payoutFee = parseBaseUnits(payout.feeBase, maximum);
    const net = parseBaseUnits(payout.netBase, maximum);
    if (gross === undefined || payoutFee === undefined || net === undefined) {
      payoutsOk = false;
      violations.push(`Payout for ${payout.githubUserId} has invalid base-unit amounts`);
      continue;
    }
    payoutGrossSum += gross;
    const expectedFee = poolFeeBase(gross, feeMonthOf(report.period));
    if (payoutFee !== expectedFee || net !== gross - expectedFee) {
      payoutsOk = false;
      violations.push(`Payout for ${payout.githubUserId} fails fee/net conservation`);
    }
    const expectedGross = paidByDecider.get(payout.githubUserId) ?? 0n;
    const expectedDecisions = decisionsByDecider.get(payout.githubUserId) ?? 0;
    const expectedPaidDecisions = paidDecisionsByDecider.get(payout.githubUserId) ?? 0;
    if (gross !== expectedGross || payout.decisions !== expectedDecisions || payout.paidDecisions !== expectedPaidDecisions) {
      payoutsOk = false;
      violations.push(`Payout for ${payout.githubUserId} does not match receipt totals`);
    }
    const expectedDigest = computePayoutSourceDigest(report.fund.fundId, report.period, payout.githubUserId, payout.grossBase, report.reportSha256);
    if (payout.sourceDigest !== expectedDigest) {
      payoutsOk = false;
      violations.push(`Payout sourceDigest mismatch for ${payout.githubUserId}`);
    }
  }
  if (seenPayoutActors.size !== paidByDecider.size) {
    payoutsOk = false;
    violations.push(`Payout row count ${String(seenPayoutActors.size)} does not match paid decider count ${String(paidByDecider.size)}`);
  }
  if (totalPaid !== undefined && payoutGrossSum !== totalPaid) {
    conservation = false;
    payoutsOk = false;
    violations.push(`Payout gross sum ${payoutGrossSum.toString()} does not equal totalPaidBase ${totalPaid.toString()}`);
  }

  return {
    ok: violations.length === 0,
    report,
    checks: {
      receiptHashes,
      reportHash,
      sequenceAndUniqueness,
      noOwnPr,
      verdictIndependence,
      maintainerCap,
      monthlyBudget,
      conservation,
      payouts: payoutsOk,
    },
    violations,
  };
}

export function formatFundAmount(baseText: string, decimals: number): string {
  const parsed = parseBaseUnits(baseText);
  if (parsed === undefined || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return baseText;
  return formatBaseUnits({ value: parsed, decimals });
}
