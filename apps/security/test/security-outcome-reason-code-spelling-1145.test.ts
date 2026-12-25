// spec/security/admission.md, "A finished scan stops, waits for the operator or passes"
import { describe, expect, it } from "vitest";
import { outcomeKindOf, outcomeSummary } from "../src/admission/outcome.ts";

describe("outcome reason code spelling", () => {
  it("reads a capitalised, underscored or padded reason code as itself", () => {
    expect(outcomeKindOf([])).toBe("pass");
    expect(outcomeKindOf(["suspected-malice"])).toBe("stop");
    expect(outcomeKindOf([" Suspected_Malice " as never])).toBe("stop");
    expect(outcomeKindOf(["unsure"])).not.toBe("pass");
    const summary = outcomeSummary({
      kind: "stop",
      reasons: [
        { code: "Suspected_Malice" as never, detail: "x" },
        { code: "suspected-malice", detail: "y" },
      ],
      notes: [],
    });
    expect(summary.reasons).toHaveLength(1);
    expect(summary.reasons[0]?.code).toBe("suspected-malice");
    expect(summary.reasons[0]?.text).toContain("deliberate harm");
  });
});
