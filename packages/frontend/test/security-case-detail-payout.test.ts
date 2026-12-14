// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"; spec/settlement/privateAward.md, "Award and payment progress notify the reporter, current maintainers and financial approvers"
import { describe, expect, it } from "vitest";
import { caseOf, type SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { payoutPresentation } from "../src/screens/security/cases/labels.ts";

type Variant = {
  key: string;
  paymentState: string;
  paymentRail: string;
  settlement: unknown;
  awardState: string;
  award: { grossMinor: string; researcherMinor: string; slopMinor: string } | null;
  relatedPartyReview?: string;
  label: string;
  tone: string;
};

const transfer = (recipient: string) => ({ recipient, amountBase: "100", role: "researcher" });

const variants: ReadonlyArray<Variant> = [
  { key: "approved-notapplicable-direct", paymentState: "not-applicable", paymentRail: "direct", settlement: null, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Pending", tone: "Neutral" },
  { key: "approved-notapplicable-escrow", paymentState: "not-applicable", paymentRail: "escrow", settlement: null, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Pending", tone: "Neutral" },
  { key: "reserved-notapplicable", paymentState: "not-applicable", paymentRail: "escrow", settlement: null, awardState: "reserved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Pending", tone: "Neutral" },
  { key: "related-pending-notapplicable", paymentState: "not-applicable", paymentRail: "escrow", settlement: null, awardState: "pending", award: { grossMinor: "2000", researcherMinor: "1600", slopMinor: "400" }, relatedPartyReview: "pending", label: "Pending", tone: "Neutral" },
  { key: "pending-noaward", paymentState: "not-applicable", paymentRail: "unavailable", settlement: null, awardState: "pending", award: null, label: "No award", tone: "Neutral" },
  { key: "ineligible-noaward", paymentState: "not-applicable", paymentRail: "unavailable", settlement: null, awardState: "ineligible", award: null, label: "No award", tone: "Neutral" },
  { key: "paid-direct", paymentState: "paid", paymentRail: "direct", settlement: { state: "paid", network: "ethereum", transactionIds: ["0xabc"], confirmedTransactionIds: ["0xabc"], remainingTransfers: [], transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Paid", tone: "Positive" },
  { key: "rail-unavailable", paymentState: "rail-unavailable", paymentRail: "unavailable", settlement: null, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Unpaid", tone: "Neutral" },
  { key: "held", paymentState: "held", paymentRail: "escrow", settlement: { state: "held", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Held", tone: "Caution" },
  { key: "awaiting-external-0", paymentState: "awaiting-external-payment", paymentRail: "direct", settlement: { state: "awaiting-external-payment", network: "ethereum", transactionIds: [], confirmedTransactionIds: [], remainingTransfers: [transfer("0x111"), transfer("0x222"), transfer("0x333")], transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Ready", tone: "Neutral" },
  { key: "awaiting-external-1of3", paymentState: "awaiting-external-payment", paymentRail: "direct", settlement: { state: "awaiting-external-payment", network: "ethereum", transactionIds: ["0xabc"], confirmedTransactionIds: ["0xabc"], remainingTransfers: [transfer("0x222"), transfer("0x333")], transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "1/3 paid", tone: "Neutral" },
  { key: "awaiting-owner-commitment", paymentState: "awaiting-owner-commitment", paymentRail: "escrow", settlement: { state: "awaiting-owner-commitment", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Owner", tone: "Neutral" },
  { key: "uncertain", paymentState: "uncertain", paymentRail: "escrow", settlement: { state: "uncertain", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Unconfirmed", tone: "Neutral" },
  { key: "needs-wallet", paymentState: "needs-wallet", paymentRail: "escrow", settlement: { state: "needs-wallet", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Wallet", tone: "Neutral" },
  { key: "ready", paymentState: "ready", paymentRail: "escrow", settlement: { state: "ready", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Ready", tone: "Neutral" },
  { key: "processing", paymentState: "processing", paymentRail: "escrow", settlement: { state: "processing", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Sending", tone: "Neutral" },
  { key: "submitted", paymentState: "submitted", paymentRail: "escrow", settlement: { state: "submitted", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null }, awardState: "approved", award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" }, label: "Finalizing", tone: "Neutral" },
];

function record(v: Variant, id: string): SecurityCase {
  const decoded = caseOf({
    id,
    projectId: "slopdotcash",
    revision: 1,
    view: "restricted",
    viewerRoles: ["security-maintainer"],
    allowedActions: ["assign-triager", "revoke-triager"],
    nextStep: "No action needed.",
    nextStepDueAt: null,
    submissionState: "verified",
    receivedAt: "2026-12-01T00:00:00.000Z",
    receivedAtSource: "github-verified",
    policyRevision: 1,
    terms: { currency: "USD", decimals: 2 },
    awardState: v.awardState,
    award: v.award,
    relatedParty: "not-applicable",
    relatedPartyReview: v.relatedPartyReview ?? "not-applicable",
    paymentState: v.paymentState,
    paymentRail: v.paymentRail,
    settlement: v.settlement,
    paymentNetworks: [],
    paymentDeadline: null,
    advisory: { repository: "acme/app", ghsa: "GHSA-probe-0001", url: "https://github.com/acme/app/security/advisories/GHSA-probe-0001" },
    receiptState: "confirmed",
    remediationState: "not-started",
    disclosureState: "embargoed",
    recognition: "private",
    appealState: "none",
    events: [],
  });
  if (decoded === undefined) throw new Error(`fixture did not decode for ${v.key}`);
  return decoded;
}

describe("security case detail payout row", () => {
  for (const [i, v] of variants.entries()) {
    it(`${v.key} shows ${v.label}/${v.tone}`, () => {
      const shown = payoutPresentation(record(v, `sc_probe${String(i + 1).padStart(4, "0")}`));
      expect(shown.label).toBe(v.label);
      expect(shown.tone).toBe(v.tone);
    });
  }
});
