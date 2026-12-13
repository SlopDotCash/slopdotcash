// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";
import { verifyCoverage } from "../src/scanner/review/coverage.ts";
import { SCAN_REVIEW_AREAS, type ScannerEvidence } from "../src/scanner/providers/review.ts";

describe("advisoryGithubLine", () => {
  it("maps known GitHub advisory states and closeOnGithub correctly", () => {
    expect(advisoryGithubLine({ githubState: "triage", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
  });

  it("returns null for unknown states including Object.prototype property names", () => {
    expect(advisoryGithubLine({ githubState: "toString", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: "constructor", receiptState: "rejected", maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "__proto__", receiptState: null, maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "", receiptState: null, maintainer: false })).toBeNull();
  });
});

describe("verifyCoverage visibility gaps", () => {
  it("lists each gap once even when the evidence already named the verified one", () => {
    const area = SCAN_REVIEW_AREAS[0];
    const evidence = {
      review: { reviewer: "astra", status: "completed" },
      coverage: Object.fromEntries(SCAN_REVIEW_AREAS.map((name) => [name, name === area ? "partial" : "complete"])),
      coverageGaps: [{ threat: area, supplied: false, reference: "elsewhere.ts" }],
      visibilityGaps: [`astra:${area}:outside-revision`, "other-gap", "other-gap"],
    } as unknown as ScannerEvidence;
    const verified = verifyCoverage(evidence, { kind: "single", supplied: new Set(), elsewhere: new Set(), covered: new Set() });
    expect(verified.visibilityGaps).toEqual([`astra:${area}:outside-revision`, "other-gap"]);
  });
});
