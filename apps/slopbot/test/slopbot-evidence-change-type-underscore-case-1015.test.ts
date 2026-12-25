// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { describe, expect, it } from "vitest";
import { missingSubmissionEvidence, type PolicyText } from "../src/review/evidence.ts";

const guide: PolicyText = {
  path: "CONTRIBUTING.md",
  truncated: false,
  text: [
    "# Contributing",
    "",
    "## Evidence",
    "",
    "- Change types: docs, non-ui, ui, performance or hardware",
    "- Test results: the command you ran and its output",
    "- Proof of change: what the change does, before and after",
    "- Runtime logs: logs for a non-ui change",
    "- UI video: a video link for a ui change",
    "- Benchmarks: numbers for a performance change",
    "- On-device testing: device results for a hardware change",
    "",
  ].join("\n"),
};

const bodyWith = (changeType: string) =>
  [
    "## Evidence",
    "",
    `- Change types: ${changeType}`,
    "- Test results: pnpm test passed all forty retry cases",
    "- Proof of change: failed fetches are now retried and logged with attempt counts",
    "- Runtime logs: https://logs.slop.test/runs/42",
    "",
    "Made via @slopdotcash",
  ].join("\n");

describe("declared change type reading", () => {
  it("counts Non_UI and Non-UI as the non-ui change type", () => {
    expect(missingSubmissionEvidence(bodyWith("Non_UI"), [guide])).toBeNull();
    expect(missingSubmissionEvidence(bodyWith("Non-UI"), [guide])).toBeNull();
    expect(missingSubmissionEvidence(bodyWith("non-ui"), [guide])).toBeNull();
    expect(missingSubmissionEvidence(bodyWith("banana"), [guide])?.fields).toContain("Change types");
  });
});
