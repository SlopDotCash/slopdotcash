import { describe, expect, it } from "vitest";
import { awardPending, disclosureRelevant, eventActor, matchesReport, ownerResponse, paymentLabel, payoutPresentation, submissionPresentation } from "../src/screens/security/cases/labels.ts";

const record = (fields: Record<string, unknown>) => fields as never;

describe("a security case recorded with underscores", () => {
  it("still reads its submission, award and payment state", () => {
    expect(submissionPresentation(record({ submissionState: "Verified", receivedAtSource: "slop_received" }))).toEqual({ tone: "Positive", icon: "Check", label: "Slop received" });
    expect(awardPending(record({ award: {}, awardState: "Pending", relatedPartyReview: "Pending", paymentRail: "direct" }))).toBe("In review");
    expect(awardPending(record({ award: {}, awardState: "pending", relatedPartyReview: "approved", paymentRail: "Direct" }))).toBe("Awaiting approval");
    expect(paymentLabel(record({ paymentRail: "Direct", paymentState: "awaiting_owner_commitment", award: {}, settlement: null }))).toBe("Payer");
    expect(paymentLabel(record({ paymentRail: "direct", paymentState: "not_applicable", award: {}, settlement: null }))).toBe("Pending");
    expect(paymentLabel(record({ paymentRail: "direct", paymentState: "processing", award: {}, settlement: { state: "awaiting_external_payment", confirmedTransactionIds: ["a"], remainingTransfers: [{}] } }))).toBe("1/2 paid");
    expect(payoutPresentation(record({ paymentRail: "direct", paymentState: "Paid", award: {}, settlement: null })).tone).toBe("Positive");
    expect(payoutPresentation(record({ paymentRail: "direct", paymentState: "Held", award: {}, settlement: null })).tone).toBe("Caution");
  });
  it("still reads its events, disclosure and report filters", () => {
    expect(eventActor("submit_direct")).toBe("Reporter");
    expect(eventActor("verify_link")).toBe("GitHub");
    expect(eventActor("request_information")).toBe("Program team");
    expect(ownerResponse(record({ events: [{ kind: "request_information", reason: "why" }] }))).toBe("why");
    expect(disclosureRelevant(record({ remediationState: "mitigation_verified", disclosureState: "embargoed" }))).toBe(true);
    expect(disclosureRelevant(record({ remediationState: "open", disclosureState: "Embargoed" }))).toBe(false);
    expect(matchesReport(record({ allowedActions: [], receiptState: "needs_information" }), "waiting")).toBe(true);
    expect(matchesReport(record({ allowedActions: [], receiptState: "out_of_scope", paymentState: "held", awardState: "pending", submissionState: "claimed", award: null }), "resolved")).toBe(true);
    expect(matchesReport(record({ allowedActions: ["verify_link"], receiptState: "confirmed" }), "review")).toBe(true);
  });
});
