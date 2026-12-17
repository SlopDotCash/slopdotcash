import { describe, expect, it } from "vitest";
import { scanReview } from "../src/scanner/run/compose.ts";
describe("scan finding count", () => {
  it("a completed review counts the findings it carries", () => {
    const evidence = {
      review: { status: "completed", verdict: "no-findings", provider: "p", model: "m", promptPolicyRevision: "r", inputManifestSha256: "0".repeat(64), runId: "run", findingCount: 99 },
      findings: [{ severity: "low" }],
      coverage: null,
      verifiedCoverage: undefined,
    } as never;
    expect(scanReview(evidence).findingCount).toBe(1);
  });
});
