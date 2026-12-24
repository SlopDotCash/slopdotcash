// spec/security/routineDecisions.md, "Two independent calls must agree before a close, and a plausible loss of funds closes nothing"
import { describe, expect, it } from "vitest";
import { routineProposal } from "../src/analysis/prompts.ts";

const input = { doesNotQualify: [], earlierReports: [] };
const answer = (severity: string) =>
  JSON.stringify({ lossOfFundsPlausible: true, duplicateOfCaseId: null, doesNotQualifyIndex: null, proof: "missing", missing: ["reproduction-steps"], severity });

describe("a routine severity answered padded or in capitals", () => {
  it("still counts as that severity", () => {
    expect(routineProposal(answer(" Critical "), input)?.severity).toBe("critical");
    expect(routineProposal(answer("HIGH"), input)?.severity).toBe("high");
  });

  it("still counts the plain severity and discards an unknown one", () => {
    expect(routineProposal(answer("low"), input)?.severity).toBe("low");
    expect(routineProposal(answer("severe"), input)).toBeUndefined();
    expect(routineProposal(answer(""), input)).toBeUndefined();
  });
});
