// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { expect, test } from "vitest";
import { planArtifacts, planCounts } from "../src/artifacts/policy.ts";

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

test("planArtifacts treats release uploads differing only in repository casing as one artifact", () => {
  const body = [
    "<!-- evidence-row:before-screenshots -->",
    "![before](https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/shot.png)",
    "",
    "<!-- evidence-row:after-screenshots -->",
    "![after](https://github.com/slopdotcash/SLOPDOTCASH/releases/download/pr-evidence/shot.png)",
  ].join("\n");

  const selection = {
    body,
    rows: [
      { id: "before-screenshots", label: "Before screenshots" },
      { id: "after-screenshots", label: "After screenshots" },
    ],
    uploadsOnly: false,
    repositories: ["SlopDotCash/slopdotcash"],
  };

  const planned = planArtifacts(selection);
  expect(planned.artifacts).toHaveLength(1);
  expect(planned.limits.map((limit) => limit.status)).toEqual(["artifact-conflict", "artifact-conflict"]);
  expect(planCounts(selection)).toEqual({ referenceCount: 2, uniqueArtifactCount: 1 });
});
