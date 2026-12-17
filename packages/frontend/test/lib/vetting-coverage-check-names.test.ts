import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (state: string, outcome: string) => ({
  coverage: { source: { state, items: 3 } }, checks: { lint: outcome },
  artifacts: [], findings: [], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its coverage states and check outcomes", () => {
  expect(Result.isSuccess(decode(result("complete", "passed")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded coverage state or check outcome", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value, "passed")))).toBe(false);
    expect(Result.isSuccess(decode(result("complete", value)))).toBe(false);
  }
});
