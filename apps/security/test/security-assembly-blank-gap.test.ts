import { describe, expect, it } from "vitest";
import { parseProvenanceReport } from "../src/evidence/assembly.ts";
const report = (gap: string) => ({
  schema: "slop-provenance-comparison-v1", state: "quarantined", executionAuthorized: false, publicationAuthorized: false,
  source: { repository: "owner/repo", commitSha: "a".repeat(40), treeSha: "b".repeat(40) },
  inputs: ["source-inventory", "source-archive", "release-archive"].map((role) => ({ role, sha256: "c".repeat(64), bytes: 1 })),
  changes: [], visibilityGaps: [gap], sourceVisibilityGaps: [],
});
describe("assembly visibility gap", () => {
  it("a blank gap names no gap", () => {
    expect(() => parseProvenanceReport(report("   "))).toThrow();
    expect(() => parseProvenanceReport(report(""))).toThrow();
  });
  it("a named gap still reads", () => {
    expect(parseProvenanceReport(report("missing archive")).visibilityGaps).toEqual(["missing archive"]);
  });
});
