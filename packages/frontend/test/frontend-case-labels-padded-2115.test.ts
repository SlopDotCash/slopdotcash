// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { awardText, canPay, caseTitle, disclosureRelevant, eventActor, eventLabel, matchesReport, ownerResponse, paymentLabel, payoutPresentation, receiptPresentation, recoveryStep, relatedPartyPresentation, severityPresentation, submissionPresentation } from "../src/screens/security/cases/labels.ts";

const record = (overrides: Record<string, unknown>) => ({
  id: " case-12345678 ",
  advisory: null,
  submissionState: " Verified ",
  receivedAtSource: " Slop-Received ",
  receiptState: " Confirmed ",
  award: null,
  terms: null,
  awardState: " Approved ",
  relatedPartyReview: " Pending ",
  paymentRail: " Direct ",
  paymentState: " Paid ",
  settlement: null,
  allowedActions: [" Decide "],
  viewerRoles: [" Financial "],
  events: [{ kind: " Decide ", reason: " because " }],
  remediationState: " Resolved ",
  disclosureState: " Embargoed ",
  ...overrides,
});

describe("security case recording spelling", () => {
  it("labels a padded case the same as an ordinary one", () => {
    expect(receiptPresentation(" Confirmed ")).toEqual({ tone: "Positive", icon: "Dot", label: "Confirmed" });
    expect(submissionPresentation(record({}) as never)).toEqual({ tone: "Positive", icon: "Check", label: "Slop received" });
    expect(relatedPartyPresentation(" Pending ")).toEqual({ tone: "Caution", icon: "Dot", label: "Pending" });
    expect(severityPresentation(" Critical ")).toEqual({ tone: "Negative", icon: "Dot", label: "critical" });
    expect(awardText(record({}) as never)).toBe("Approved");
    expect(paymentLabel(record({}) as never)).toBe("Paid");
    expect(payoutPresentation(record({}) as never)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
    expect(eventLabel(" Request-Information ")).toBe("Info requested");
    expect(eventActor(" Appeal ")).toBe("Reporter");
    expect(ownerResponse(record({}) as never)).toBe("because");
    expect(disclosureRelevant(record({}) as never)).toBe(true);
    expect(matchesReport(record({}) as never, " Review " as never)).toBe(true);
    expect(recoveryStep(" Wallet-Required ")).toEqual(["Reporter", "Confirm wallet"]);
    expect(canPay(record({}) as never)).toBe(true);
    expect(caseTitle(record({ advisory: { ghsa: " GHSA-abcd " } }) as never)).toBe("GHSA-abcd");
  });

  it("still shows an unknown state as itself", () => {
    expect(receiptPresentation(" Bogus ")).toEqual({ tone: "Neutral", icon: "Dot", label: "Bogus" });
    expect(canPay(record({ viewerRoles: [" Viewer "] }) as never)).toBe(false);
    expect(disclosureRelevant(record({ remediationState: " Open " }) as never)).toBe(false);
  });
});
