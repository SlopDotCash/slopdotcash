// spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
import { describe, expect, it } from "vitest";
import type { RecordedResult } from "../src/admission/result.ts";
import { findingsLocationOf } from "../src/admission/summary.ts";

const result = (evidence: string): RecordedResult =>
  ({ artifacts: [], findings: [{ evidence }] }) as unknown as RecordedResult;

describe("findings location", () => {
  it("resolves dot segments before naming the location", () => {
    expect(findingsLocationOf(result("slop-skill-template/../src/index.ts:3"))).toBe("repository");
    expect(findingsLocationOf(result("src/../slop-skill-template/x.ts:1"))).toBe("template");
  });
  it("still names plain template and repository paths", () => {
    expect(findingsLocationOf(result("slop-skill-template/SKILL.md:1"))).toBe("template");
    expect(findingsLocationOf(result("src/index.ts:3"))).toBe("repository");
  });
});
