// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { describe, expect, it } from "vitest";
import { reclaimDueAt } from "../src/screens/fee/SubmissionFeePage.tsx";
describe("deposit reclaim unreadable", () => {
  it("an unreadable deposit paid time reads as reclaim due, not never due", () => {
    expect(reclaimDueAt("soon", Date.parse("2026-12-16T00:00:00.000Z"))).toBe(true);
    expect(reclaimDueAt("", Date.parse("2026-12-16T00:00:00.000Z"))).toBe(true);
  });
  it("readable paid times keep their reading", () => {
    const now = Date.parse("2026-12-16T00:00:00.000Z");
    expect(reclaimDueAt("2026-12-15T00:00:00.000Z", now)).toBe(false);
    expect(reclaimDueAt("2000-01-01T00:00:00.000Z", now)).toBe(true);
  });
});
