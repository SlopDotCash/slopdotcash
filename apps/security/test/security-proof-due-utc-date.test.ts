import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";
describe("proof due utc date", () => {
  it("names the UTC day of an offset due instant", () => {
    const text = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2026-12-20T01:00:00+02:00", missing: ["reproduction-steps"] });
    expect(text).toContain("by 2026-12-19 (UTC)");
    const plain = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2026-12-20T01:00:00.000Z", missing: ["reproduction-steps"] });
    expect(plain).toContain("by 2026-12-20 (UTC)");
  });
});
