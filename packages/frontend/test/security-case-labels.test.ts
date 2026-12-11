// spec/security/cases.md, "Story: Obtain a human decision on every report the routine pass leaves open"
import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";
import { caseOf } from "../src/screens/security/cases/case.schema.ts";
import {
  awardText,
  escalationLabel,
  eventLabel,
  listPresentation,
  lossLabel,
  paymentLabel,
  receiptPresentation,
  relatedPartyPresentation,
  severityPresentation,
  submissionPresentation,
} from "../src/screens/security/cases/labels.ts";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

const unknownStates = ["not-a-state", "toString", "constructor", "hasOwnProperty", "__proto__"];

const record = (change: Record<string, unknown> = {}) => {
  const decoded = caseOf({
    id: "sc_probe0001",
    projectId: "slopdotcash",
    revision: 1,
    view: "reporter",
    viewerRoles: ["reporter"],
    allowedActions: [],
    nextStep: "Slop is confirming this report with GitHub.",
    nextStepDueAt: null,
    submissionState: "verified",
    receivedAt: null,
    receivedAtSource: null,
    policyRevision: null,
    terms: null,
    awardState: "pending",
    award: null,
    relatedParty: "not-applicable",
    relatedPartyReview: "not-applicable",
    paymentState: "unpaid",
    paymentRail: "escrow",
    settlement: null,
    paymentNetworks: [],
    paymentDeadline: null,
    ...change,
  });
  if (decoded === undefined) throw new Error("fixture did not decode");
  return decoded;
};

const failed = (failureCode: string) =>
  githubSubmissionStatus(
    { state: "failed", failureCode } as unknown as Parameters<typeof githubSubmissionStatus>[0],
    0,
  );

const screening = (state: string) =>
  submissionStatus(
    {
      intake: { state, canForward: false, routingState: "pending", reviewedAt: null },
    } as unknown as Parameters<typeof submissionStatus>[0],
    0,
  );

describe("security case labels", () => {
  it("labels a known receipt state and falls back for unknown states", () => {
    expect(receiptPresentation("confirmed")).toMatchObject({ label: "Confirmed", tone: "Positive" });
    for (const state of unknownStates) {
      expect(receiptPresentation(state)).toMatchObject({ label: state, tone: "Neutral" });
    }
  });

  it("labels a known submission state and falls back for unknown states", () => {
    expect(submissionPresentation(record())).toEqual({ label: "Received", tone: "Positive", icon: "Check" });
    for (const state of unknownStates) {
      expect(submissionPresentation(record({ submissionState: state }))).toEqual({
        label: state,
        tone: "Neutral",
        icon: "Clock",
      });
    }
  });

  it("labels known list states and falls back for unknown states", () => {
    expect(listPresentation(record({ submissionState: "claimed" }))).toEqual({
      label: "Checking",
      tone: "Caution",
      icon: "Dot",
    });
    expect(listPresentation(record())).toEqual({ label: "Received", tone: "Neutral", icon: "Dot" });
    for (const state of unknownStates) {
      expect(listPresentation(record({ submissionState: state }))).toEqual({
        label: state,
        tone: "Neutral",
        icon: "Dot",
      });
    }
  });

  it("labels a known related-party review and falls back for unknown reviews", () => {
    expect(relatedPartyPresentation("approved")).toMatchObject({ label: "Approved", tone: "Positive" });
    for (const state of unknownStates) {
      expect(relatedPartyPresentation(state)).toMatchObject({ label: state, tone: "Neutral" });
    }
  });

  it("tones a known severity and falls back for unknown severities", () => {
    expect(severityPresentation("critical")).toMatchObject({ label: "critical", tone: "Negative" });
    for (const state of unknownStates) {
      expect(severityPresentation(state)).toMatchObject({ label: state, tone: "Neutral" });
    }
  });

  it("labels a known award state and falls back for unknown states", () => {
    expect(awardText(record())).toBe("Pending");
    for (const state of unknownStates) {
      expect(awardText(record({ awardState: state }))).toBe(state);
    }
  });

  it("labels a known payment state and falls back for unknown states", () => {
    expect(paymentLabel(record({ paymentState: "paid" }))).toBe("Paid");
    for (const state of unknownStates) {
      expect(paymentLabel(record({ paymentState: state }))).toBe(state);
    }
  });

  it("labels a known event kind and falls back for unknown kinds", () => {
    expect(eventLabel("submit")).toBe("Submitted");
    for (const state of unknownStates) {
      expect(eventLabel(state)).toBe(state);
    }
  });

  it("labels a known potential loss and falls back for unknown values", () => {
    expect(lossLabel("likely")).toEqual(["Likely", "Negative"]);
    for (const state of unknownStates) {
      expect(lossLabel(state)).toBeUndefined();
    }
  });

  it("labels a known escalation reason and falls back for unknown reasons", () => {
    expect(escalationLabel("private-security-case")).toBe("Every private security case goes to a moderator");
    for (const state of unknownStates) {
      expect(escalationLabel(state)).toBe(state);
    }
  });
});

describe("clearance state label", () => {
  it("labels a known state and falls back for unknown states", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    for (const state of unknownStates) {
      expect(clearanceStateLabel(state)).toBe(state);
    }
  });
});

describe("program summary labels", () => {
  it("labels a known failure code and falls back for unknown codes", () => {
    expect(failed("invalid")).toBe("GitHub rejected the report fields. Fix them and send again.");
    for (const state of unknownStates) {
      expect(failed(state)).toBe("GitHub did not accept the report.");
    }
  });

  it("labels a known screening state and falls back for unknown states", () => {
    expect(screening("queued")).toBe("Queued");
    for (const state of unknownStates) {
      expect(screening(state)).toBe("Unscreened");
    }
  });
});
