// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { worstCoverage } from "../src/scanner/review/coverage.ts";

type Coverage = Parameters<typeof worstCoverage>[0][number];

describe("worst coverage", () => {
  it("reads an unknown coverage state as missing instead of complete", () => {
    expect(worstCoverage(["complete", "partial"])).toBe("partial");
    expect(worstCoverage(["complete", "unknown" as unknown as Coverage])).toBe("missing");
    expect(worstCoverage(["constructor" as unknown as Coverage])).toBe("missing");
    expect(worstCoverage([])).toBe("complete");
  });
});
