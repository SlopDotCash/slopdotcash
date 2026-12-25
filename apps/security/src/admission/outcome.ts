// spec/security/admission.md, "A finished scan stops, waits for the operator or passes"
import { type OutcomeFacts, type OutcomeKind, noOpenFact, scanOutcome } from "../../gen/security__admission.ts";

export const outcomeKinds = ["stop", "decide", "pass"] as const;
export type ScanOutcomeKind = (typeof outcomeKinds)[number];

export const reasonCodes = ["suspected-malice", "contributor-harm", "critical-finding", "unread-content", "unverified-execution", "safety-bypass", "unsure", "uncleared-match", "incomplete-review"] as const;
export type ReasonCode = (typeof reasonCodes)[number];

export interface OutcomeReason {
  readonly code: ReasonCode;
  readonly detail: string;
}

export interface ScanOutcome {
  readonly kind: ScanOutcomeKind;
  readonly reasons: ReadonlyArray<OutcomeReason>;
  readonly notes: ReadonlyArray<string>;
}

export interface OutcomeSummary {
  readonly kind: ScanOutcomeKind;
  readonly reasons: ReadonlyArray<{ readonly code: ReasonCode; readonly text: string }>;
}

const facts: Readonly<Record<ReasonCode, keyof OutcomeFacts>> = {
  "suspected-malice": "suspectedMalice",
  "contributor-harm": "contributorHarm",
  "critical-finding": "criticalFinding",
  "unread-content": "unreadContent",
  "unverified-execution": "unverifiedExecution",
  "safety-bypass": "safetyBypass",
  unsure: "unsure",
  "uncleared-match": "unclearedMatch",
  "incomplete-review": "incompleteReview",
};

const kinds: Readonly<Record<OutcomeKind, ScanOutcomeKind>> = { OutcomeStop: "stop", OutcomeDecide: "decide", OutcomePass: "pass" };

const reasonTexts: Readonly<Record<ReasonCode, string>> = {
  "suspected-malice": "A reviewer suspects deliberate harm.",
  "contributor-harm": "Installing, building, testing or reading the contributor instructions could hurt a contributor.",
  "critical-finding": "A stranger could steal users' money or take over a server.",
  "unread-content": "It holds a program or outside code the scan could not read.",
  "unverified-execution": "Something unverified runs by itself on install or build.",
  "safety-bypass": "It is built to bypass AI safety rules.",
  unsure: "A reviewer is unsure about something it found.",
  "uncleared-match": "A keyword match was not called harmless by both reviewers.",
  "incomplete-review": "A review did not finish.",
};

/** @throws {never} */
const recordedCode = (code: ReasonCode): ReasonCode => (typeof code === "string" ? code.trim().toLowerCase().replaceAll("_", "-") : code) as ReasonCode;

/** @throws {never} */
export function outcomeKindOf(codes: ReadonlyArray<ReasonCode>): ScanOutcomeKind {
  const known = codes.map(recordedCode).filter((code) => Object.hasOwn(facts, code));
  return kinds[scanOutcome({ ...noOpenFact, ...Object.fromEntries(known.map((code) => [facts[code], true])) })];
}

/** @throws {never} */
export function outcomeSummary(outcome: ScanOutcome): OutcomeSummary {
  const codes = [...new Set(outcome.reasons.map((reason) => recordedCode(reason.code)))].filter((code) => Object.hasOwn(reasonTexts, code));
  return { kind: outcome.kind, reasons: codes.map((code) => ({ code, text: reasonTexts[code] })) };
}
