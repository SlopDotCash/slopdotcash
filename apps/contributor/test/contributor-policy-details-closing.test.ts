import { describe, expect, it } from "vitest";
import { planArtifacts, planCounts } from "../src/artifacts/policy.ts";

describe("contributor evidence row details closing tag", () => {
  it("stops at the blank line after a details block closed with whitespace", () => {
    const logUrl = "https://github.com/acme/widget/actions/runs/1";
    const unrelatedUrl = "https://github.com/acme/widget/actions/runs/2";
    const body = [
      "- [x] Backend logs",
      "  <details>",
      "  <summary>Backend logs</summary>",
      "",
      `  - [log](${logUrl})`,
      "  </details >",
      "",
      `Unrelated: ${unrelatedUrl}`,
    ].join("\n");
    const plan = planArtifacts(body, ["acme/widget"]);
    expect(plan.references.map((reference) => reference.url)).toEqual([logUrl]);
    expect(planCounts(plan)).toEqual({ required: 1, reused: 0, trajectories: 0, ocr: 0 });
  });
});
