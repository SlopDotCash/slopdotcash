// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { expect, test } from "vitest";
import { extractEvidenceRows, trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const logUrl = "https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc";
const bulletUrl = "https://github.com/user-attachments/assets/abcdef01-2345-6789-abcd-ef0123456789";
const trailingUrl = "https://github.com/user-attachments/assets/99999999-8888-7777-6666-555555555555";

test("extractEvidenceRows retains content inside a row whose first line opens <details>", () => {
  const body = [
    "<!-- evidence-row:backend-logs -->",
    "<details>",
    "<summary>Backend logs</summary>",
    "",
    `- [server log](${logUrl})`,
    `- [worker log](${bulletUrl})`,
    "</details>",
    "",
    `Unrelated link outside row: ${trailingUrl}`,
  ].join("\n");

  const rows = extractEvidenceRows(body);
  const rowText = rows.get("backend-logs") ?? "";
  const artifacts = trustedArtifacts(rowText, ["SlopDotCash/slopdotcash"]);
  expect(artifacts.map((artifact) => artifact.url)).toEqual([logUrl, bulletUrl]);
});

test("extractEvidenceRows still stops after a single-line closed <details> block", () => {
  const body = [
    "<!-- evidence-row:backend-logs -->",
    `<details><summary>Log</summary>${logUrl}</details>`,
    "",
    `Outside row: ${trailingUrl}`,
  ].join("\n");

  const rows = extractEvidenceRows(body);
  const rowText = rows.get("backend-logs") ?? "";
  const artifacts = trustedArtifacts(rowText, ["SlopDotCash/slopdotcash"]);
  expect(artifacts.map((artifact) => artifact.url)).toEqual([logUrl]);
});

test("extractEvidenceRows keeps an artifact after a blank line under its label", () => {
  const body = [
    "<!-- evidence-row:after-screenshots -->",
    "After:",
    "",
    `![After](${logUrl})`,
    "",
    `Outside row: ${trailingUrl}`,
  ].join("\n");

  const rows = extractEvidenceRows(body);
  const rowText = rows.get("after-screenshots") ?? "";
  const artifacts = trustedArtifacts(rowText, ["SlopDotCash/slopdotcash"]);
  expect(artifacts.map((artifact) => artifact.url)).toEqual([logUrl]);
});

test("extractEvidenceRows keeps two artifacts on one line after a blank line", () => {
  const body = [
    "<!-- evidence-row:after-screenshots -->",
    "After:",
    "",
    `![Before](${logUrl}) ![After](${trailingUrl})`,
  ].join("\n");

  const rows = extractEvidenceRows(body);
  const rowText = rows.get("after-screenshots") ?? "";
  const artifacts = trustedArtifacts(rowText, ["SlopDotCash/slopdotcash"]);
  expect(artifacts.map((artifact) => artifact.url)).toEqual([logUrl, trailingUrl]);
});
