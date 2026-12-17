import { describe, expect, it } from "vitest";
import { awaitingApproval } from "../src/screens/cycles/labels.ts";
describe("blank approved at", () => {
  it("a blank approval time is not an approval", () => {
    const now = Date.parse("2026-01-02T00:00:00Z");
    expect(awaitingApproval({ state: "review", approvedAt: "  ", reviewEndsAt: "2026-01-01T00:00:00Z" }, now)).toBe(true);
    expect(awaitingApproval({ state: "review", approvedAt: "2026-01-01T12:00:00Z", reviewEndsAt: "2026-01-01T00:00:00Z" }, now)).toBe(false);
  });
});
