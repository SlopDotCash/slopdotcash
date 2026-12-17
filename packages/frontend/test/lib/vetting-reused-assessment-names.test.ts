import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (reusedAssessmentId: string | null) => ({
  reusedAssessmentId, artifacts: [], findings: [], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its reused assessment when present", () => {
  expect(Result.isSuccess(decode(result("assessment-42")))).toBe(true);
  expect(Result.isSuccess(decode(result(null)))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded reused assessment", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value)))).toBe(false);
  }
});
