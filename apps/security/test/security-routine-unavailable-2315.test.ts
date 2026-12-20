// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason unavailable outcome", () => {
  it("does not claim screening read a report it could not read", () => {
    const text = routineReason({ outcome: "unavailable", exclusionLine: null, proofDueAt: null, missing: [] });
    expect(text).toContain("could not read this report");
    expect(text).not.toContain("screening read this report");
  });

  it("keeps the acknowledged wording", () => {
    const text = routineReason({ outcome: "acknowledged", exclusionLine: null, proofDueAt: null, missing: [] });
    expect(text).toContain("screening read this report and passed it to the project owner");
  });
});
