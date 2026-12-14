// spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"
import { describe, expect, it } from "vitest";
import { parseProvenanceReport } from "../src/evidence/assembly.ts";

const digest = "a".repeat(64);
const report = (repository: string) => ({
  schema: "slop-provenance-comparison-v1",
  state: "quarantined",
  executionAuthorized: false,
  publicationAuthorized: false,
  source: { repository, commitSha: "b".repeat(40), treeSha: "c".repeat(40) },
  inputs: [
    { role: "source-inventory", sha256: digest, bytes: 1 },
    { role: "source-archive", sha256: digest, bytes: 1 },
    { role: "release-archive", sha256: digest, bytes: 1 },
  ],
  changes: [],
  visibilityGaps: [],
  sourceVisibilityGaps: [],
});

describe("provenance repository", () => {
  it("refuses a report naming a dot-segment repository", () => {
    expect(() => parseProvenanceReport(report("../.."))).toThrow();
    expect(() => parseProvenanceReport(report("./repo"))).toThrow();
    expect(() => parseProvenanceReport(report("owner/.."))).toThrow();
    expect(parseProvenanceReport(report("owner/repo")).source.repository).toBe("owner/repo");
    expect(parseProvenanceReport(report("acme.org/widget.js")).source.repository).toBe("acme.org/widget.js");
  });
});
