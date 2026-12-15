// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { planCounts } from "../src/artifacts/policy.ts";

const artifactUrl = "https://github.com/user-attachments/assets/11111111-1111-1111-1111-111111111111";
const rows = [{ id: "backend-logs", label: "Backend logs" }];

describe("evidence row blank runs before a details block", () => {
  it("still includes artifacts inside a details block after blank lines, and still stops at a following paragraph", () => {
    const withDetails = [
      "<!-- evidence-row:backend-logs -->",
      "Backend logs:",
      "",
      "  ",
      "<details>",
      `[log](${artifactUrl})`,
      "</details>",
    ].join("\n");
    expect(planCounts({ body: withDetails, rows, uploadsOnly: false, repositories: [] })).toEqual({
      referenceCount: 1,
      uniqueArtifactCount: 1,
    });

    const withParagraph = [
      "<!-- evidence-row:backend-logs -->",
      "Backend logs:",
      "",
      `[log](${artifactUrl})`,
    ].join("\n");
    expect(planCounts({ body: withParagraph, rows, uploadsOnly: false, repositories: [] })).toEqual({
      referenceCount: 0,
      uniqueArtifactCount: 0,
    });
  });

  it("plans a row separated from its details block by a long blank run in linear time", () => {
    const body = `<!-- evidence-row:backend-logs -->\nBackend logs:\n${"\n".repeat(60_000)}<details>\n[log](${artifactUrl})\n</details>\n`;
    const started = performance.now();
    const counts = planCounts({ body, rows, uploadsOnly: false, repositories: [] });
    const elapsedMs = performance.now() - started;
    expect(counts).toEqual({ referenceCount: 1, uniqueArtifactCount: 1 });
    expect(elapsedMs).toBeLessThan(2_000);
  });
});
