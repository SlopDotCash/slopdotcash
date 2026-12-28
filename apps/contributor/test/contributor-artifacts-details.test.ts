// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { expect, test } from "vitest";
import { planArtifacts, planCounts, trustedArtifacts } from "../src/artifacts/policy.ts";

const logUrl = "https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc";
const bulletUrl = "https://github.com/user-attachments/assets/abcdef01-2345-6789-abcd-ef0123456789";
const trailingUrl = "https://github.com/user-attachments/assets/99999999-8888-7777-6666-555555555555";

test("planArtifacts keeps artifacts inside a row whose first line opens <details>", () => {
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

  const selection = {
    body,
    rows: [{ id: "backend-logs", label: "Backend logs" }],
    uploadsOnly: false,
    repositories: ["SlopDotCash/slopdotcash"],
  };

  const planned = planArtifacts(selection);
  expect(planned.references.map((ref) => ref.url)).toEqual([logUrl, bulletUrl]);
  expect(planCounts(selection)).toEqual({ referenceCount: 2, uniqueArtifactCount: 2 });
});

test("planArtifacts still stops at a blank line after a single-line closed <details> block", () => {
  const body = [
    "<!-- evidence-row:backend-logs -->",
    `<details><summary>Log</summary>${logUrl}</details>`,
    "",
    `Outside row: ${trailingUrl}`,
  ].join("\n");

  const planned = planArtifacts({
    body,
    rows: [{ id: "backend-logs", label: "Backend logs" }],
    uploadsOnly: false,
    repositories: ["SlopDotCash/slopdotcash"],
  });

  expect(planned.references.map((ref) => ref.url)).toEqual([logUrl]);
});

test("trustedArtifacts counts percent-encoded spellings of one release asset once", () => {
  const release = "https://github.com/acme/widget/releases/download/pr-evidence/report.json";
  const text = [release, release.replace("report", "%72eport"), release.replace("report.json", "report%2Ejson")].join("\n");
  const artifacts = trustedArtifacts(text, ["acme/widget"]);
  expect(artifacts).toHaveLength(1);
  expect(artifacts[0]?.identity).toBe(release);
});

test("planArtifacts refuses one release asset reused across rows under a percent-encoded spelling", () => {
  const release = "https://github.com/acme/widget/releases/download/pr-evidence/report.json";
  const body = [
    "<!-- evidence-row:before-screenshots -->",
    `- [before](${release})`,
    "<!-- evidence-row:after-screenshots -->",
    `- [after](${release.replace("report", "%72eport")})`,
  ].join("\n");
  const planned = planArtifacts({
    body,
    rows: [
      { id: "before-screenshots", label: "Before screenshots" },
      { id: "after-screenshots", label: "After screenshots" },
    ],
    uploadsOnly: false,
    repositories: ["acme/widget"],
  });
  expect(planned.artifacts).toHaveLength(1);
  expect(planned.limits.map((limit) => limit.status)).toEqual(["artifact-conflict", "artifact-conflict"]);
});
