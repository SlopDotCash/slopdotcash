// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { describe, expect, it } from "vitest";
import { hasSlopParticipationFooter, missingSubmissionEvidence, type PolicyText } from "../src/review/evidence.ts";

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

const completeEvidence = [
  "## Evidence",
  "",
  "- Change types: non-ui",
  "- Test results: pnpm test passed all forty retry cases",
  "- Proof of change: failed fetches are now retried and logged with attempt counts",
  "- Runtime logs: https://logs.slop.test/runs/42",
  "",
  "Made via @slopdotcash",
].join("\n");

describe("evidence markdown visibility with fenced code blocks and HTML comments", () => {
  it("keeps Evidence and participation footer visible after an unclosed HTML comment inside a fenced code block", () => {
    const body = [
      "Fixes HTML comment handling in snippets:",
      "",
      "```html",
      "<!-- unclosed example comment inside code fence",
      "```",
      "",
      completeEvidence,
    ].join("\n");

    expect(hasSlopParticipationFooter(body)).toBe(true);
    expect(missingSubmissionEvidence(body, [guide])).toBeNull();
  });

  it("does not swallow Evidence between an HTML comment opener inside a fence and a later HTML comment closer", () => {
    const body = [
      "Repro snippet:",
      "",
      "```html",
      "<!-- start marker inside code fence",
      "```",
      "",
      "## Evidence",
      "",
      "- Change types: non-ui",
      "- Test results: pnpm test passed all forty retry cases",
      "- Proof of change: failed fetches are now retried and logged with attempt counts",
      "- Runtime logs: https://logs.slop.test/runs/42",
      "",
      "<!-- trailing maintainer note -->",
      "",
      "Made via @slopdotcash",
    ].join("\n");

    expect(hasSlopParticipationFooter(body)).toBe(true);
    expect(missingSubmissionEvidence(body, [guide])).toBeNull();
  });

  it("ignores an unclosed fence opener that appears inside a real HTML comment", () => {
    const body = [
      "<!--",
      "```",
      "-->",
      "",
      completeEvidence,
    ].join("\n");

    expect(hasSlopParticipationFooter(body)).toBe(true);
    expect(missingSubmissionEvidence(body, [guide])).toBeNull();
  });

  it("still strips real HTML comments and fenced code blocks hiding the participation footer", () => {
    const hiddenByComment = [
      "<!--",
      completeEvidence,
      "-->",
    ].join("\n");
    const hiddenByFence = [
      "```md",
      completeEvidence,
      "```",
    ].join("\n");

    expect(hasSlopParticipationFooter(hiddenByComment)).toBe(false);
    expect(hasSlopParticipationFooter(hiddenByFence)).toBe(false);
  });
});
