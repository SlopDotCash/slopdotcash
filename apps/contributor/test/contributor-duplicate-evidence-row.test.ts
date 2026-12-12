// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { planArtifacts, planCounts } from "../src/artifacts/policy.ts";

const firstUrl = "https://github.com/user-attachments/assets/11111111-1111-1111-1111-111111111111";
const secondUrl = "https://github.com/user-attachments/assets/22222222-2222-2222-2222-222222222222";

describe("duplicate evidence-row markers", () => {
  it("counts artifacts from every block for the same row", () => {
    const selection = {
      body: [
        "<!-- evidence-row:backend-logs -->",
        `First log: ${firstUrl}`,
        "",
        "<!-- evidence-row:backend-logs -->",
        `Second log: ${secondUrl}`,
      ].join("\n"),
      rows: [{ id: "backend-logs", label: "Backend logs" }],
      uploadsOnly: false,
      repositories: ["SlopDotCash/slopdotcash"],
    };

    expect(planCounts(selection)).toEqual({ referenceCount: 2, uniqueArtifactCount: 2 });
    expect(planArtifacts(selection).references.map((reference) => reference.url)).toEqual([firstUrl, secondUrl]);
  });

  it("keeps a non-empty block when a later duplicate marker is empty", () => {
    const selection = {
      body: [
        "<!-- evidence-row:backend-logs -->",
        `First log: ${firstUrl}`,
        "",
        "<!-- evidence-row:backend-logs -->",
        "N/A - no additional backend log.",
      ].join("\n"),
      rows: [{ id: "backend-logs", label: "Backend logs" }],
      uploadsOnly: false,
      repositories: ["SlopDotCash/slopdotcash"],
    };

    expect(planCounts(selection)).toEqual({ referenceCount: 1, uniqueArtifactCount: 1 });
    expect(planArtifacts(selection).references.map((reference) => reference.url)).toEqual([firstUrl]);
  });
});
