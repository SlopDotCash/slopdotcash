// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { describe, expect, it } from "vitest";
import { githubIdOf } from "../src/screens/profiles/profile.ts";
import { caseOf, type SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { listPresentation } from "../src/screens/security/cases/labels.ts";

function record(submissionState: string, receiptState?: string): SecurityCase {
  const decoded = caseOf({
    id: "sc_probe0001",
    projectId: "slopdotcash",
    revision: 1,
    view: "reporter",
    viewerRoles: ["reporter"],
    allowedActions: [],
    nextStep: "Slop is confirming this report with GitHub.",
    nextStepDueAt: null,
    submissionState,
    receivedAt: null,
    receivedAtSource: null,
    policyRevision: null,
    terms: null,
    awardState: "not-applicable",
    award: null,
    relatedParty: "not-applicable",
    relatedPartyReview: "not-applicable",
    paymentState: "not-applicable",
    paymentRail: "direct",
    settlement: null,
    paymentNetworks: [],
    paymentDeadline: null,
    ...(receiptState === undefined ? {} : { receiptState }),
  });
  if (decoded === undefined) throw new Error("fixture did not decode");
  return decoded;
}

const cases: ReadonlyArray<readonly [string, string | undefined, string, string]> = [
  ["claimed", "received", "Checking", "Caution"],
  ["link-rejected", "received", "Unconfirmed", "Negative"],
  ["verified", "triaging", "In review", "Neutral"],
  ["verified", "needs-information", "Info needed", "Caution"],
  ["verified", "rejected", "Rejected", "Negative"],
  ["verified", undefined, "Received", "Neutral"],
  ["claimed", undefined, "Checking", "Caution"],
  ["link-rejected", undefined, "Unconfirmed", "Negative"],
];

describe("security case list badge", () => {
  for (const [submissionState, receiptState, label, tone] of cases) {
    it(`${submissionState}+${receiptState ?? "-"} shows ${label}/${tone} like the detail view`, () => {
      const shown = listPresentation(record(submissionState, receiptState));
      expect(shown).toEqual({ label, tone, icon: "Dot" });
    });
  }
});

describe("profile GitHub id from avatar (spec/frontend/views.md, \"A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login\")", () => {
  it("does not name user zero for the placeholder avatar", () => {
    expect(githubIdOf({ id: "not-a-node-id", avatarUrl: "https://avatars.githubusercontent.com/u/0?size=160" })).toBeUndefined();
    expect(githubIdOf({ id: "not-a-node-id", avatarUrl: "https://avatars.githubusercontent.com/u/42?size=160" })).toBe("42");
  });
});
