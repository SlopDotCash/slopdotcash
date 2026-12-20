// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { describe, expect, it } from "vitest";
import { missingSubmissionEvidence, type PolicyText } from "../src/review/evidence.ts";

// The published guide writes each field label in backticks, e.g. `- \`Change types:\` ...`.
const guide: PolicyText = {
  path: "CONTRIBUTING.md",
  truncated: false,
  text: [
    "# Contributing",
    "",
    "## Evidence",
    "",
    "- `Change types:` comma-separated list from `docs`, `non-ui`, `ui`, `performance`, `hardware`",
    "- `Test results:` commands run and concrete results",
    "- `Proof of change:` reproducible before-and-after result",
    "- `Runtime logs:` concrete logs or checkable HTTPS link for `non-ui` changes",
    "- `UI video:` checkable HTTPS before-and-after video link for `ui` changes",
    "- `Benchmarks:` matched base/head workload measurements for `performance` changes",
    "- `On-device testing:` physical device, build and observed result for `hardware` changes",
    "",
  ].join("\n"),
};

const fields = [
  "- `Change types:` non-ui",
  "- `Test results:` pnpm test passed all forty retry cases",
  "- `Proof of change:` failed fetches are now retried and logged with attempt counts",
  "- `Runtime logs:` https://logs.slop.test/runs/42",
];

const signed = (lines: string[]) => ["Work", "", "## Evidence", "", ...lines, "", "Made via @slopdotcash"].join("\n");

describe("missingSubmissionEvidence with labels as the guide writes them", () => {
  it("counts backticked evidence labels as their fields", () => {
    expect(missingSubmissionEvidence(signed(fields), [guide])).toBeNull();
  });

  it("still counts plain evidence labels", () => {
    expect(missingSubmissionEvidence(signed(fields.map((line) => line.replaceAll("`", ""))), [guide])).toBeNull();
  });

  it("still refuses a field given twice, once plain and once backticked", () => {
    const duplicated = [...fields, "- Test results: pnpm test passed all forty retry cases"];
    expect(missingSubmissionEvidence(signed(duplicated), [guide])?.fields).toEqual(["Test results"]);
  });
});
