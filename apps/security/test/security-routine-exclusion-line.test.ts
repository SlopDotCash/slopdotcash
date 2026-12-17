// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason exclusion line", () => {
  it("quotes the published exclusion as one line", () => {
    const reason = routineReason({
      outcome: "does-not-qualify",
      exclusionLine: "  Theory only:\nno runnable proof\tis provided  ",
      proofDueAt: null,
      missing: [],
    });
    expect(reason).toContain('"Theory only: no runnable proof is provided"');
    expect(reason).not.toContain("\n");
  });
  it("keeps a single-line exclusion as written", () => {
    const reason = routineReason({ outcome: "does-not-qualify", exclusionLine: "Known issues", proofDueAt: null, missing: [] });
    expect(reason).toContain('"Known issues"');
  });
});
