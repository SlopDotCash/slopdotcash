import { describe, expect, it } from "vitest";
import { planArtifacts, planCounts } from "../src/artifacts/policy.ts";

describe("contributor evidence row details closing tag", () => {
  it("stops at the blank line after a details block closed with whitespace", () => {
    const logUrl = "https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc";
    const trailingUrl = "https://github.com/user-attachments/assets/99999999-8888-7777-6666-555555555555";
    const body = [
      "<!-- evidence-row:backend-logs -->",
      "<details>",
      "<summary>Backend logs</summary>",
      "",
      `- [server log](${logUrl})`,
      "</details >",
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
    expect(planned.references.map((reference) => reference.url)).toEqual([logUrl]);
    expect(planCounts(selection)).toEqual({ referenceCount: 1, uniqueArtifactCount: 1 });
  });
});
