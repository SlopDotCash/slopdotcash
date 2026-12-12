// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { assert, describe, it } from "@effect/vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason", () => {
  it("does not print undefined when a needs-proof reason has no proof deadline", () => {
    assert.strictEqual(
      routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: null, missing: ["reproduction-steps"] }),
      "Slop's screening did not find reproduction steps in this report. Add this to your saved report. If no new version arrives, the report closes as no proof received.",
    );
  });

  it("keeps the proof deadline when one is present", () => {
    assert.strictEqual(
      routineReason({
        outcome: "needs-proof",
        exclusionLine: null,
        proofDueAt: "2027-01-15T00:00:00.000Z",
        missing: ["runnable-proof"],
      }),
      "Slop's screening did not find a runnable proof (a test, a script or exact commands) in this report. Add this to your saved report by 2027-01-15 (UTC). If no new version arrives by then, the report closes as no proof received.",
    );
  });

  it("does not quote an empty exclusion line", () => {
    for (const exclusionLine of [null, "", "   "]) {
      assert.strictEqual(
        routineReason({ outcome: "does-not-qualify", exclusionLine, proofDueAt: null, missing: [] }),
        "Slop's screening closed this report because it matches the program's published \"Does not qualify\" list. If you think this is wrong, you can appeal once and the project owner will review the report.",
      );
    }
  });

  it("keeps a published exclusion line when one is present", () => {
    assert.strictEqual(
      routineReason({ outcome: "does-not-qualify", exclusionLine: "Reports without a runnable proof", proofDueAt: null, missing: [] }),
      "Slop's screening closed this report because it matches the program's published \"Does not qualify\" list: \"Reports without a runnable proof\". If you think this is wrong, you can appeal once and the project owner will review the report.",
    );
  });
});
