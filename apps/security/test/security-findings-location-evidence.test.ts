// spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
import { describe, expect, it } from "vitest";
import { findingsLocationOf } from "../src/admission/summary.ts";
import type { RecordedResult } from "../src/admission/result.ts";

function locationOf(evidence: string) {
  return findingsLocationOf({ artifacts: [], findings: [{ evidence }] } as unknown as RecordedResult);
}

describe("findingsLocationOf evidence paths", () => {
  it.each([
    ["slop-skill-template/SKILL.md", "template"],
    ["slop-skill-template/SKILL.md:10", "template"],
    ["slop-skill-template/SKILL.md:10:5", "template"],
    ["slop-skill-template/SKILL.md:10-20", "template"],
    ["slop-skill-template/SKILL.md#L10", "template"],
    ["slop-skill-template/SKILL.md#L10-L20", "template"],
    ["slop-skill-template/SKILL.md#signals", "template"],
    ["src/index.ts:1-2", "repository"],
    ["src/index.ts#L1-L2", "repository"],
    ["not a path", "unknown"],
  ])("locates evidence %s as %s", (evidence, expected) => {
    expect(locationOf(evidence)).toBe(expected);
  });
});
