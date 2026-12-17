import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (summary: string) => ({
  artifacts: [], findings: [{ severity: "high", category: "network", summary }], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its finding summary", () => {
  expect(Result.isSuccess(decode(result("outbound call to an unlisted host")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded finding summary", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value)))).toBe(false);
  }
});
