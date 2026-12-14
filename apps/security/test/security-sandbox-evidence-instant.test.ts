// spec/security/sandbox.md, "Story: Execute one verified artifact in isolation and always destroy the sandbox"
import { describe, expect, it } from "vitest";
import { validEvidence } from "../src/scanner/sandboxClient/client.vibe";

const digest = "a".repeat(64);
function evidence(startedAt: string, completedAt: string) {
  return {
    schema: "slop-isolated-artifact-v1" as const,
    runId: "123e4567-e89b-12d3-a456-426614174000",
    startedAt,
    completedAt,
    imageSha256: digest,
    sourceSha: "b".repeat(40),
    artifactSha256: digest,
    interpreter: "binary" as const,
    internetEnabled: false,
    status: "exited" as const,
    exitCode: 0,
    stdoutBase64: "",
    stderrBase64: "",
    outputComplete: true,
  };
}

describe("validEvidence", () => {
  it("accepts evidence timed at real instants", () => {
    expect(validEvidence(evidence("2026-12-14T00:00:00.000Z", "2026-12-14T00:00:01.000Z"), digest, "binary")).toBe(true);
  });

  it("refuses evidence timed on a day that does not exist", () => {
    expect(validEvidence(evidence("2026-02-30T00:00:00.000Z", "2026-03-02T00:00:01.000Z"), digest, "binary")).toBe(false);
    expect(validEvidence(evidence("2026-12-14", "2026-12-15"), digest, "binary")).toBe(false);
  });
});
