// spec/security/routineDecisions.md, "Two independent calls must agree before a close, and a plausible loss of funds closes nothing"
import { describe, expect, it } from "vitest";
import { routineProposal } from "../src/analysis/prompts.ts";

const input = { doesNotQualify: [], earlierReports: [] };
const answer = (proof: string, missing: ReadonlyArray<string>) =>
  JSON.stringify({ lossOfFundsPlausible: true, duplicateOfCaseId: null, doesNotQualifyIndex: null, proof, missing, severity: "high" });

describe("routine proposal", () => {
  it("refuses an answer whose proof and missing list disagree", () => {
    expect(routineProposal(answer("present", ["runnable-proof"]), input)).toBeUndefined();
    expect(routineProposal(answer("missing", []), input)).toBeUndefined();
    expect(routineProposal(answer("missing", ["not-a-word"]), input)).toBeUndefined();
    expect(routineProposal(answer("present", []), input)?.proof).toBe("present");
    expect(routineProposal(answer("missing", ["runnable-proof"]), input)?.missing).toEqual(["runnable-proof"]);
  });
});
