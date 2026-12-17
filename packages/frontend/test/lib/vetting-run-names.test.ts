import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (environmentRun: string, scanRun: string) => ({
  environment: { runId: environmentRun }, scan: { runId: scanRun },
  artifacts: [], findings: [], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its environment and scan runs", () => {
  expect(Result.isSuccess(decode(result("env-1", "scan-1")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded environment or scan run", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value, "scan-1")))).toBe(false);
    expect(Result.isSuccess(decode(result("env-1", value)))).toBe(false);
  }
});
