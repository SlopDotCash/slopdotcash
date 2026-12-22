//@ backend dafny
// spec/points/journal.md, "History is append-only, chained and never moves an occurrence time"; spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision"

interface Award { actor: { id: string }; projectId: string; category: string; amount: number; occurredAt: string; sourceId: string; sourceUrl: string; workUnitId: string; provisional: boolean }
interface Penalty { category: string; debit: number; reversedAt: string | null; reversal: string | null }
interface Decision { sourceId: string; effectiveAt: string; delta: number }
interface Revision { id: string; previous: string | null; recordedAt: string; sourceRule: string; award: Award; penalty?: Penalty; decision?: Decision }
interface Coverage { from: string; to: string }

const penaltyRulePrefix = "slopbot-penalties-v";
const traceDoublingFrom = "2026-12-01T00:00:00.000Z";

function before(a: string, b: string): boolean {
  let i = 0;
  while (i < a.length && i < b.length && a.charCodeAt(i) === b.charCodeAt(i)) {
    //@ invariant 0 <= i && i <= a.length && i <= b.length
    //@ decreases a.length - i
    i = i + 1;
  }
  if (i < a.length && i < b.length) return a.charCodeAt(i) < b.charCodeAt(i);
  return a.length < b.length;
}

function digitAt(text: string, at: number): boolean {
  //@ requires 0 <= at && at < text.length
  const code = text.charCodeAt(at);
  return 48 <= code && code <= 57;
}

function cycleValid(cycle: string): boolean {
  if (cycle.length !== 7) return false;
  const tens = cycle.charCodeAt(5);
  const units = cycle.charCodeAt(6);
  const month = (tens === 48 && 49 <= units && units <= 57) || (tens === 49 && 48 <= units && units <= 50);
  return digitAt(cycle, 0) && digitAt(cycle, 1) && digitAt(cycle, 2) && digitAt(cycle, 3) && cycle.charCodeAt(4) === 45 && month;
}

function ruleFits(revision: Revision): boolean {
  const rule = revision.sourceRule.trim().toLowerCase();
  const category = revision.award.category.trim().toLowerCase();
  if (category === "slopbot-penalty") return rule.length > penaltyRulePrefix.length && rule.slice(0, penaltyRulePrefix.length) === penaltyRulePrefix;
  if (category === "payout-received") return rule === "verified-payout-v1";
  return rule === "slop-score-v1" || rule === "slop-score-v2" || rule === "github-merged-history-v1";
}

function amountFits(award: Award): boolean {
  const category = award.category.trim().toLowerCase();
  if (category === "evaluated-contribution") return award.amount >= 0 && award.amount <= 240 && award.amount % 30 === 0;
  return category === "slopbot-penalty" ? award.amount <= 0 : award.amount >= 0;
}

function awardFits(revision: Revision, generatedAt: string): boolean {
  const award = revision.award;
  return amountFits(award) && !before(revision.recordedAt.trim(), award.occurredAt.trim()) && !before(generatedAt.trim(), revision.recordedAt.trim()) && ruleFits(revision);
}

function reversalFits(revision: Revision, penalty: Penalty): boolean {
  const reversedAt = penalty.reversedAt;
  if (reversedAt === null) return penalty.reversal === null;
  return penalty.reversal !== null && revision.award.amount === 0
    && !before(reversedAt.trim(), revision.award.occurredAt.trim()) && !before(revision.recordedAt.trim(), reversedAt.trim());
}

function penaltyFits(revision: Revision): boolean {
  const award = revision.award;
  const penalty = revision.penalty;
  const decision = revision.decision;
  if (award.category.trim().toLowerCase() !== "slopbot-penalty") return penalty === undefined;
  if (penalty === undefined || decision === undefined) return false;
  return !award.provisional && decision.sourceId.trim() === award.sourceId.trim() && -award.amount <= penalty.debit
    && award.workUnitId.trim() === award.sourceId.trim() + ":penalty" && reversalFits(revision, penalty);
}

function payoutFits(award: Award): boolean {
  if (award.category.trim().toLowerCase() !== "payout-received") return true;
  const sourceId = award.sourceId.trim();
  if (sourceId.length < 14) return false;
  const cycle = sourceId.slice(7, 14);
  return (award.amount === 0 || award.amount === 25) && !award.provisional && cycleValid(cycle)
    && sourceId === "payout:" + cycle + ":" + award.actor.id.trim()
    && award.workUnitId.trim() === sourceId
    && award.sourceUrl.trim() === "https://slop.cash/cycles/" + award.projectId.trim() + "/" + cycle;
}

function doublingFits(revision: Revision): boolean {
  const award = revision.award;
  if (award.category.trim().toLowerCase() !== "trace-doubling") return true;
  return !award.provisional && revision.decision === undefined && revision.sourceRule.trim().toLowerCase() === "slop-score-v2" && !before(award.occurredAt.trim(), traceDoublingFrom);
}

function linked(revision: Revision, prior: Revision | null): boolean {
  if (prior === null) return revision.previous === null;
  return revision.previous !== null && revision.previous.trim() === prior.id.trim();
}

function decisionFits(revision: Revision, prior: Revision | null): boolean {
  const decision = revision.decision;
  if (decision === undefined) return true;
  const base = prior === null ? 0 : prior.award.amount;
  return (revision.sourceRule.trim().toLowerCase() === "slop-score-v2" || revision.award.category.trim().toLowerCase() === "slopbot-penalty")
    && !before(revision.recordedAt.trim(), decision.effectiveAt.trim())
    && decision.delta === revision.award.amount - base;
}

function occurrenceKept(revision: Revision, prior: Revision | null): boolean {
  if (prior === null) return true;
  return prior.award.occurredAt.trim() === revision.award.occurredAt.trim() && !before(revision.recordedAt.trim(), prior.recordedAt.trim());
}

function penaltyKept(revision: Revision, prior: Revision | null): boolean {
  if (prior === null) return true;
  const kept = prior.penalty;
  if (kept === undefined) return true;
  const next = revision.penalty;
  if (next === undefined) return false;
  if (kept.category.trim().toLowerCase() !== next.category.trim().toLowerCase() || kept.debit !== next.debit || prior.sourceRule.trim().toLowerCase() !== revision.sourceRule.trim().toLowerCase()) return false;
  return kept.reversedAt === null || (next.reversedAt !== null && kept.reversedAt.trim() === next.reversedAt.trim() && (kept.reversal === null ? next.reversal === null : next.reversal !== null && kept.reversal.trim() === next.reversal.trim()));
}

/** @throws {never} */
export function revisionFault(revision: Revision, prior: Revision | null, generatedAt: string): string {
  if (!awardFits(revision, generatedAt)) return "award";
  if (!penaltyFits(revision)) return "penalty";
  if (!payoutFits(revision.award)) return "payout";
  if (!doublingFits(revision)) return "doubling";
  if (!linked(revision, prior)) return "previous";
  if (!decisionFits(revision, prior)) return "decision";
  if (!occurrenceKept(revision, prior)) return "moved";
  if (!penaltyKept(revision, prior)) return "penalty-moved";
  return "";
}

/** @throws {never} */
export function coverageOrdered(entry: Coverage): boolean {
  return before(entry.from.trim(), entry.to.trim());
}
