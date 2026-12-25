import { describe, expect, it } from "vitest";
import { outcomeKindOf, outcomeSummary } from "../src/admission/outcome.ts";

describe("a scan reason code recorded with underscores", () => {
  it("still decides and summarises as its code", () => {
    expect(outcomeKindOf(["suspected_malice" as never])).toBe("stop");
    expect(outcomeKindOf([])).toBe("pass");
    const summary = outcomeSummary({
      kind: "stop",
      reasons: [
        { code: "suspected_malice" as never, detail: "first" },
        { code: "suspected-malice", detail: "second" },
      ],
      notes: [],
    });
    expect(summary.reasons).toEqual([{ code: "suspected-malice", text: "A reviewer suspects deliberate harm." }]);
  });
});
