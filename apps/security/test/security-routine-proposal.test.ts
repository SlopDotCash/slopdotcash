import { assert, describe, it } from "@effect/vitest";
import { routineProposal } from "../src/analysis/prompts.ts";

const input = { doesNotQualify: ["spam / no impact"], earlierReports: [{ id: "case-1" }] } as never;
const reading = (patch: Record<string, unknown>) => JSON.stringify({
  lossOfFundsPlausible: false,
  duplicateOfCaseId: null,
  doesNotQualifyIndex: null,
  proof: "present",
  missing: [],
  severity: "high",
  ...patch,
});

describe("routineProposal consistency", () => {
  it('refuses self-contradictory readings instead of counting them toward a close (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
    assert.deepStrictEqual(
      {
        coherentPresent: routineProposal(reading({}), input)?.proof,
        coherentMissing: routineProposal(reading({ proof: "missing", missing: ["runnable-proof"] }), input)?.proof,
        coherentDuplicate: routineProposal(reading({ duplicateOfCaseId: "case-1" }), input)?.duplicateOfCaseId,
        presentWithMissing: routineProposal(reading({ missing: ["reproduction-steps", "runnable-proof"] }), input),
        missingWithEmpty: routineProposal(reading({ proof: "missing", missing: [] }), input),
        missingWithUnknown: routineProposal(reading({ proof: "missing", missing: ["banana"] }), input),
        duplicateAndDnq: routineProposal(reading({ duplicateOfCaseId: "case-1", doesNotQualifyIndex: 0 }), input),
      },
      {
        coherentPresent: "present",
        coherentMissing: "missing",
        coherentDuplicate: "case-1",
        presentWithMissing: undefined,
        missingWithEmpty: undefined,
        missingWithUnknown: undefined,
        duplicateAndDnq: undefined,
      },
    );
  });
});
