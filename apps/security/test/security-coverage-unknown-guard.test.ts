// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { worstCoverage } from "../src/scanner/review/coverage.ts";

describe("worstCoverage", () => {
  it("reads the worst known coverage", () => {
    expect(worstCoverage(["complete", "partial"])).toBe("partial");
    expect(worstCoverage(["missing"])).toBe("missing");
    expect(worstCoverage(["complete"])).toBe("complete");
  });

  it("does not read an unknown coverage state as complete", () => {
    expect(worstCoverage(["bogus" as never])).toBe("missing");
    expect(worstCoverage(["complete", "bogus" as never])).toBe("missing");
  });
});
