// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"; spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { caseOf, type SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { filterOption, matchesReport, type ReportFilter } from "../src/screens/security/cases/labels.ts";

const shares = { grossMinor: "1000", researcherMinor: "800", slopMinor: "200" };

type Patch = {
  submissionState: string;
  receiptState?: string;
  appealState?: string;
  awardState: string;
  award: typeof shares | null;
  paymentState: string;
  relatedPartyReview: string;
  allowedActions: Array<string>;
  viewerRoles: Array<string>;
  nextStep: string;
};

function record(patch: Patch, id: string): SecurityCase {
  const decoded = caseOf({
    id,
    projectId: "slopdotcash",
    revision: 1,
    view: "restricted",
    reporter: { githubLogin: "octocat" },
    viewerRoles: patch.viewerRoles,
    allowedActions: patch.allowedActions,
    nextStep: patch.nextStep,
    nextStepDueAt: null,
    submissionState: patch.submissionState,
    receivedAt: "2026-12-01T00:00:00.000Z",
    receivedAtSource: "github-verified",
    policyRevision: 1,
    terms: { currency: "USD", decimals: 2 },
    awardState: patch.awardState,
    award: patch.award,
    relatedParty: "not-applicable",
    relatedPartyReview: patch.relatedPartyReview,
    paymentState: patch.paymentState,
    paymentRail: "direct",
    settlement: null,
    paymentNetworks: [],
    paymentDeadline: null,
    ...(patch.receiptState === undefined ? {} : { receiptState: patch.receiptState }),
    remediationState: "not-started",
    disclosureState: "embargoed",
    recognition: "private",
    ...(patch.appealState === undefined ? {} : { appealState: patch.appealState }),
  });
  if (decoded === undefined) throw new Error("fixture did not decode");
  return decoded;
}

const cases: ReadonlyArray<readonly [string, Patch, Readonly<Record<Exclude<ReportFilter, "all">, boolean>>]> = [
  [
    "link-rejected",
    {
      submissionState: "link-rejected",
      awardState: "not-applicable",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: [],
      viewerRoles: ["security-maintainer"],
      nextStep: "GitHub does not show this report as a private report from this account.",
    },
    { review: false, waiting: false, award: false, resolved: true },
  ],
  [
    "closed-paid",
    {
      submissionState: "verified",
      receiptState: "confirmed",
      awardState: "approved",
      award: shares,
      paymentState: "paid",
      relatedPartyReview: "not-applicable",
      allowedActions: ["assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "No action needed.",
    },
    { review: false, waiting: false, award: false, resolved: true },
  ],
  [
    "closed-rejected",
    {
      submissionState: "verified",
      receiptState: "rejected",
      awardState: "pending",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "No action needed.",
    },
    { review: false, waiting: false, award: false, resolved: true },
  ],
  [
    "closed-duplicate",
    {
      submissionState: "verified",
      receiptState: "duplicate",
      awardState: "pending",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "No action needed.",
    },
    { review: false, waiting: false, award: false, resolved: true },
  ],
  [
    "closed-out-of-scope",
    {
      submissionState: "verified",
      receiptState: "out-of-scope",
      awardState: "pending",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "No action needed.",
    },
    { review: false, waiting: false, award: false, resolved: true },
  ],
  [
    "closed-ineligible",
    {
      submissionState: "verified",
      receiptState: "confirmed",
      awardState: "ineligible",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "No action needed.",
    },
    { review: false, waiting: false, award: false, resolved: true },
  ],
  [
    "review-control",
    {
      submissionState: "verified",
      receiptState: "received",
      awardState: "pending",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["request-information", "decide", "assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "Review the report and the AI summary, then decide or ask the reporter for information.",
    },
    { review: true, waiting: false, award: false, resolved: false },
  ],
  [
    "waiting-control",
    {
      submissionState: "verified",
      receiptState: "needs-information",
      awardState: "pending",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["request-information", "decide", "assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "Waiting for the reporter's answer; decide when ready.",
    },
    { review: true, waiting: true, award: false, resolved: false },
  ],
  [
    "award-control",
    {
      submissionState: "verified",
      receiptState: "confirmed",
      awardState: "pending",
      award: shares,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["award", "assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "Choose an award amount or no award.",
    },
    { review: false, waiting: false, award: true, resolved: false },
  ],
  [
    "claimed-verify",
    {
      submissionState: "claimed",
      awardState: "not-applicable",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["verify-link", "reject-link"],
      viewerRoles: ["security-maintainer"],
      nextStep: "Slop is confirming this report with GitHub.",
    },
    { review: true, waiting: false, award: false, resolved: false },
  ],
  [
    "confirmed-noaward",
    {
      submissionState: "verified",
      receiptState: "confirmed",
      awardState: "pending",
      award: null,
      paymentState: "not-applicable",
      relatedPartyReview: "not-applicable",
      allowedActions: ["assign-triager", "revoke-triager"],
      viewerRoles: ["security-maintainer"],
      nextStep: "No action needed.",
    },
    { review: false, waiting: false, award: false, resolved: false },
  ],
];

describe("security case list Closed filter", () => {
  for (const [key, patch, expected] of cases) {
    it(`${key} matches the filter its state calls for`, () => {
      const shown = record(patch, `sc_probe${key}`);
      expect(matchesReport(shown, "all")).toBe(true);
      for (const filter of ["review", "waiting", "award", "resolved"] as const) {
        expect(matchesReport(shown, filter)).toBe(expected[filter]);
      }
    });
  }

  it("counts the link-rejected case in the Closed option", () => {
    const list = cases.map(([, patch], index) => record(patch, `sc_probe${index}`));
    expect(filterOption("all", "All", list)).toBe("All");
    expect(filterOption("review", "Review", list)).toBe("Review 3");
    expect(filterOption("waiting", "Waiting", list)).toBe("Waiting 1");
    expect(filterOption("award", "Award", list)).toBe("Award 1");
    expect(filterOption("resolved", "Closed", list)).toBe("Closed 6");
  });
});
