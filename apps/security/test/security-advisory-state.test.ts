// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { routineProposal } from "../src/analysis/prompts.ts";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisoryGithubLine", () => {
  it("maps known GitHub advisory states and closeOnGithub correctly", () => {
    expect(advisoryGithubLine({ githubState: "triage", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
  });

  it("returns null for unknown states including Object.prototype property names", () => {
    expect(advisoryGithubLine({ githubState: "toString", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: "constructor", receiptState: "rejected", maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "__proto__", receiptState: null, maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "", receiptState: null, maintainer: false })).toBeNull();
  });
});

describe('routine proposal proof consistency (spec/security/routineDecisions.md, "Two independent calls must agree before a close, and a plausible loss of funds closes nothing")', () => {
  it("refuses a proposal whose proof verdict and missing list disagree", () => {
    const input = { doesNotQualify: [], earlierReports: [] };
    const raw = (proof: string, missing: string[]) =>
      JSON.stringify({ lossOfFundsPlausible: false, duplicateOfCaseId: null, doesNotQualifyIndex: null, proof, missing, severity: "low" });
    expect(routineProposal(raw("present", ["runnable-proof"]), input)).toBeUndefined();
    expect(routineProposal(raw("missing", []), input)).toBeUndefined();
    expect(routineProposal(raw("missing", ["affected-code"]), input)?.missing).toEqual(["affected-code"]);
    expect(routineProposal(raw("present", []), input)?.proof).toBe("present");
  });
});
