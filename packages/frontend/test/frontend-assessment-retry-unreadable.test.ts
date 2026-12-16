// spec/slopbot/assessmentInbox.md, "Only a matching accepted final outcome at or after the gap resolves it"
import { describe, expect, it } from "vitest";
import { untilRetry } from "../src/screens/admin/IncompleteAssessments.tsx";
describe("assessment retry unreadable", () => {
  it("an unreadable retry time reads as queued, not days away", () => {
    const now = Date.parse("2026-12-16T00:00:00.000Z");
    expect(untilRetry("soon", now)).toBe("queued");
    expect(untilRetry("2026-12-16T01:00:00.000Z", Number.NaN)).toBe("queued");
  });
  it("a readable retry time still counts down", () => {
    const now = Date.parse("2026-12-16T00:00:00.000Z");
    expect(untilRetry("2026-12-16T00:30:00.000Z", now)).toBe("in 30m");
    expect(untilRetry("2026-12-15T23:00:00.000Z", now)).toBe("due");
  });
});
