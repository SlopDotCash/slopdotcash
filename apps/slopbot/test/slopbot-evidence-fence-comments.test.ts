// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasSlopParticipationFooter, missingSubmissionEvidence, type PolicyText } from "../src/review/evidence.ts";
import { declaredIntegrationBranch } from "../src/value/evidence/policy.ts";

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

  it("does not treat a backtick run whose info string contains a backtick as a fence opener", () => {
    const body = [
      "``` `pnpm test` output quoted inline, not a fence",
      "",
      completeEvidence,
    ].join("\n");
    const tildeFence = [
      "~~~ `pnpm test`",
      completeEvidence,
      "~~~",
    ].join("\n");

    expect(hasSlopParticipationFooter(body)).toBe(true);
    expect(missingSubmissionEvidence(body, [guide])).toBeNull();
    expect(hasSlopParticipationFooter(tildeFence)).toBe(false);
  });

  it("keeps the footer after a multiline code span containing a fence-like line", () => {
    const body = ["Quoted `<!--", "``` example`", "", "Made via @slopdotcash"].join("\n");

    expect(hasSlopParticipationFooter(body)).toBe(true);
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

  it("rejects repeated-word bypasses, placeholder phrases, and dummy or loopback URLs", () => {
    const repeatedWords = [
      "## Evidence",
      "- Change types: non-ui",
      "- Test results: ok ok ok ok ok",
      "- Proof of change: will add proof after merge completes",
      "- Runtime logs: https://127.0.0.1/runs/42",
      "",
      "Made via @slopdotcash",
    ].join("\n");
    const dummyLinks = [
      "## Evidence",
      "- Change types: ui",
      "- Test results: pnpm test passed all forty retry cases",
      "- Proof of change: https://sub.example.com/proof/1",
      "- UI video: https://videos.slop.test/todo",
      "",
      "Made via @slopdotcash",
    ].join("\n");
    const privateLinks = [
      "## Evidence",
      "- Change types: ui",
      "- Test results: pnpm test passed all forty retry cases",
      "- Proof of change: https://example.com./proof/1",
      "- UI video: https://172.16.0.1/clip",
      "",
      "Made via @slopdotcash",
    ].join("\n");

    expect(missingSubmissionEvidence(repeatedWords, [guide])?.fields).toEqual([
      "Test results",
      "Proof of change",
      "Runtime logs",
    ]);
    expect(missingSubmissionEvidence(dummyLinks, [guide])?.fields).toEqual([
      "Proof of change",
      "UI video",
    ]);
    expect(missingSubmissionEvidence(privateLinks, [guide])?.fields).toEqual([
      "Proof of change",
      "UI video",
    ]);
  });

  it("reads a setext Evidence heading and ends the section at a setext heading", () => {
    const fields = [
      "- Change types: non-ui",
      "- Test results: pnpm test passed all forty retry cases",
      "- Proof of change: failed fetches are now retried and logged with attempt counts",
      "- Runtime logs: https://logs.slop.test/runs/42",
    ];
    const setextEvidence = ["Work", "", "Evidence", "--------", "", ...fields, "", "Made via @slopdotcash"].join("\n");
    const proofUnderSetextNotes = [
      "## Evidence",
      "- Change types: non-ui",
      "- Test results: pnpm test passed all forty retry cases",
      "- Runtime logs: https://logs.slop.test/runs/42",
      "",
      "Notes",
      "-----",
      "",
      "- Proof of change: failed fetches are now retried and logged with attempt counts",
      "",
      "Made via @slopdotcash",
    ].join("\n");
    const proofUnderSetextTitle = proofUnderSetextNotes.replace("Notes\n-----", "Notes\n=====");
    const ruleAfterList = [
      "## Evidence",
      "- Change types: non-ui",
      "- Test results: pnpm test passed all forty retry cases",
      "- Runtime logs: https://logs.slop.test/runs/42",
      "---",
      "- Proof of change: failed fetches are now retried and logged with attempt counts",
      "",
      "Made via @slopdotcash",
    ].join("\n");

    expect(missingSubmissionEvidence(setextEvidence, [guide])).toBeNull();
    expect(missingSubmissionEvidence(proofUnderSetextNotes, [guide])?.fields).toEqual(["Proof of change"]);
    expect(missingSubmissionEvidence(proofUnderSetextTitle, [guide])?.fields).toEqual(["Proof of change"]);
    expect(missingSubmissionEvidence(ruleAfterList, [guide])).toBeNull();
  });

  it("activates deterministic evidence and integration branch checks on the root CONTRIBUTING.md within 64 KiB", () => {
    const rootContributing = fs.readFileSync(path.resolve(import.meta.dirname, "../../../CONTRIBUTING.md"), "utf8");
    const bytes = new TextEncoder().encode(rootContributing).length;
    const rootPolicy: PolicyText = { path: "CONTRIBUTING.md", text: rootContributing, truncated: bytes > 65536 };

    expect(bytes).toBeLessThan(65536);
    expect(declaredIntegrationBranch(rootContributing)).toBe("develop");
    expect(missingSubmissionEvidence("Fixes a bug.\n\nMade via @slopdotcash", [rootPolicy])?.fields).toEqual([
      "Change types",
      "Test results",
      "Proof of change",
    ]);
    expect(missingSubmissionEvidence(completeEvidence, [rootPolicy])).toBeNull();
  });
});
