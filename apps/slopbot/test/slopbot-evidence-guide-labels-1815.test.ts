// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { describe, expect, it } from "vitest";
import { missingSubmissionEvidence, type PolicyText } from "../src/review/evidence.ts";

const labels = [
  "- Change types: docs, non-ui, ui, performance or hardware",
  "- Test results: the command you ran and its output",
  "- Proof of change: what the change does, before and after",
  "- Runtime logs: logs for a non-ui change",
  "- UI video: a video link for a ui change",
  "- Benchmarks: numbers for a performance change",
  "- On-device testing: device results for a hardware change",
];

const guide = (hidden: string[]): PolicyText => ({
  path: "CONTRIBUTING.md",
  truncated: false,
  text: ["# Contributing", "", "## Evidence", "", ...hidden, ""].join("\n"),
});

const body = ["A change with no evidence section.", "", "Made via @slopdotcash"].join("\n");

describe("published evidence guide", () => {
  it("does not publish a guide whose labels sit inside an HTML comment", () => {
    expect(missingSubmissionEvidence(body, [guide(["<!--", ...labels, "-->"])])).toBeNull();
  });

  it("does not publish a guide whose labels sit inside a fenced block", () => {
    expect(missingSubmissionEvidence(body, [guide(["```md", ...labels, "```"])])).toBeNull();
  });

  it("still publishes a guide whose labels are visible", () => {
    expect(missingSubmissionEvidence(body, [guide(labels)])).not.toBeNull();
  });
});
