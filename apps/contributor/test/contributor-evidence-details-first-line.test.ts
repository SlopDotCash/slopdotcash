import { describe, expect, it } from "vitest";
import { planArtifacts, planCounts, requiredEvidenceRows } from "../src/artifacts/policy.ts";

const assetOne = "https://github.com/user-attachments/assets/11111111-1111-4111-8111-111111111111";
const assetTwo = "https://github.com/user-attachments/assets/22222222-2222-4222-8222-222222222222";
const assetThree = "https://github.com/user-attachments/assets/33333333-3333-4333-8333-333333333333";

describe("boundRowBlock details depth on first line", () => {
  it("keeps artifacts after a blank line when the row starts with <details>", () => {
    const body = [
      "<!-- evidence-row:backend-logs -->",
      "<details><summary>Backend logs</summary>",
      "",
      `- [server.log](${assetOne})`,
      "",
      "## Next section inside details",
      `- [worker.log](${assetTwo})`,
      "</details>",
      "",
      "## Unrelated section",
      `- [other.log](${assetThree})`,
    ].join("\n");

    const planned = planArtifacts({ body, rows: requiredEvidenceRows, uploadsOnly: false, repositories: [] });
    expect(planned.artifacts.map((artifact) => artifact.url)).toEqual([assetOne, assetTwo]);
    expect(planCounts({ body, rows: requiredEvidenceRows, uploadsOnly: false, repositories: [] })).toEqual({
      referenceCount: 2,
      uniqueArtifactCount: 2,
    });
  });

  it("still stops at a blank line when a single-line <details>...</details> closes on the first line", () => {
    const body = [
      "<!-- evidence-row:backend-logs -->",
      `<details><summary>Log</summary>${assetOne}</details>`,
      "",
      `- [outside.log](${assetTwo})`,
    ].join("\n");

    const planned = planArtifacts({ body, rows: requiredEvidenceRows, uploadsOnly: false, repositories: [] });
    expect(planned.artifacts.map((artifact) => artifact.url)).toEqual([assetOne]);
  });
});
