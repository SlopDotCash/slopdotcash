// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { verifyCoverage, type CoverageScope } from "../src/scanner/review/coverage.ts";
import { SCAN_REVIEW_AREAS, type CoverageGap, type ScannerEvidence } from "../src/scanner/providers/review.ts";

const evidence = (gaps: CoverageGap[]): ScannerEvidence =>
  ({
    review: { status: "completed", reviewer: "opus" },
    coverage: Object.fromEntries(SCAN_REVIEW_AREAS.map((area) => [area, "complete"])),
    coverageGaps: gaps,
    visibilityGaps: [],
  }) as unknown as ScannerEvidence;

const scope: CoverageScope = {
  kind: "single",
  supplied: new Set(["src/a.ts"]),
  elsewhere: new Set(),
  covered: new Set(["src/covered.ts"]),
};

describe('scanner verified coverage (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("does not verify an area complete when the reviewer reported an unreviewed supplied gap for it", () => {
    const verified = verifyCoverage(
      evidence([{ threat: "wallet-drainer", supplied: true, reference: "src/a.ts" }]),
      scope,
    );
    expect(verified.verifiedCoverage?.["wallet-drainer"]).toBe("partial");
    expect(verified.visibilityGaps).toContain("opus:wallet-drainer:partial");
  });

  it("keeps a complete claim complete when its only gap was covered elsewhere, and downgrades an outside gap", () => {
    const covered = verifyCoverage(
      evidence([{ threat: "wallet-drainer", supplied: false, reference: "src/covered.ts" }]),
      scope,
    );
    expect(covered.verifiedCoverage?.["wallet-drainer"]).toBe("complete");
    const outside = verifyCoverage(
      evidence([{ threat: "wallet-drainer", supplied: false, reference: "src/absent.ts" }]),
      scope,
    );
    expect(outside.verifiedCoverage?.["wallet-drainer"]).toBe("outside-revision");
    expect(verifyCoverage(evidence([]), scope).verifiedCoverage?.["wallet-drainer"]).toBe("complete");
  });
});
