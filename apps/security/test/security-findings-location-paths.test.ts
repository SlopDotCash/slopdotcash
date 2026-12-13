// spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
import { describe, expect, it } from "vitest";
import { findingsLocationOf } from "../src/admission/summary.ts";

describe('findings location evidence paths (spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads")', () => {
  it("locates findings in spaced, route-group, dynamic-segment, scoped, and template paths", () => {
    const located = (evidence: string) => findingsLocationOf({ artifacts: [], findings: [{ evidence }] } as never);

    expect(located("src/my file.ts:12")).toBe("repository");
    expect(located("src/(group)/page.ts:3")).toBe("repository");
    expect(located("src/[id]/page.ts:3")).toBe("repository");
    expect(located("slop-skill-template/my file.ts:1")).toBe("template");
    expect(located("@scope/pkg/index.ts:12")).toBe("repository");
    expect(located("src/a+b.ts:3")).toBe("repository");
    expect(located("src/a.ts:3")).toBe("repository");
    expect(located("not a path")).toBe("unknown");
  });
});
