// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { worstCoverage } from "../src/scanner/review/coverage.ts";

describe("worstCoverage", () => {
  it("keeps the worst known state as before", () => {
    expect(worstCoverage([])).toBe("complete");
    expect(worstCoverage(["complete", "partial"])).toBe("partial");
    expect(worstCoverage(["outside-revision", "partial"])).toBe("partial");
    expect(worstCoverage(["partial", "missing"])).toBe("missing");
  });

  it("counts a state it does not know as missing, never as complete", () => {
    expect(worstCoverage(["complete", "bogus" as never])).toBe("missing");
    expect(worstCoverage(["toString" as never])).toBe("missing");
  });
});
