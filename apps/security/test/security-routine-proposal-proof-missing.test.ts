import { describe, expect, it } from "vitest";
import { routineProposal } from "../src/analysis/prompts.ts";
const input = { doesNotQualify: [], earlierReports: [] };
const answer = (proof: string, missing: string[]) =>
  JSON.stringify({ lossOfFundsPlausible: true, duplicateOfCaseId: null, doesNotQualifyIndex: null, proof, missing, severity: "high" });
describe("routine proposal proof", () => {
  it("proof and the missing list must agree", () => {
    expect(routineProposal(answer("present", ["runnable-proof"]), input)).toBeUndefined();
    expect(routineProposal(answer("missing", []), input)).toBeUndefined();
    expect(routineProposal(answer("missing", ["unknown"]), input)).toBeUndefined();
  });
  it("agreeing proposals still parse", () => {
    expect(routineProposal(answer("present", []), input)?.proof).toBe("present");
    expect(routineProposal(answer("missing", ["runnable-proof"]), input)?.missing).toEqual(["runnable-proof"]);
  });
});
