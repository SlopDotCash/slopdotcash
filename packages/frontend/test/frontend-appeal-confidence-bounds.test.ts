// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { Result, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { AppealTriage } from "../src/screens/security/cases/case.schema.ts";
const decode = Schema.decodeUnknownResult(AppealTriage);
const triage = (confidence: number | null) => ({ state: "complete", proposedOutcome: "uphold", rationale: null, confidence, escalationReasons: [] });
describe("appeal confidence bounds", () => {
  it("a confidence past the whole scale is no triage", () => {
    expect(Result.isSuccess(decode(triage(1.5)))).toBe(false);
    expect(Result.isSuccess(decode(triage(-0.1)))).toBe(false);
  });
  it("a confidence inside the scale still reads", () => {
    expect(Result.isSuccess(decode(triage(0.5)))).toBe(true);
    expect(Result.isSuccess(decode(triage(null)))).toBe(true);
  });
});
