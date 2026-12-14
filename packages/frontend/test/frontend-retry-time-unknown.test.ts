// spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable"
import { describe, expect, it } from "vitest";
import { untilRetry } from "../src/screens/admin/IncompleteAssessments.tsx";

describe("retry time", () => {
  it("does not render a non-finite wait", () => {
    expect(untilRetry("not-a-date", 0)).toBe("unknown");
    expect(untilRetry("2026-12-14T00:00:00.000Z", Number.NEGATIVE_INFINITY)).toBe("unknown");
    expect(untilRetry("2026-12-14T00:30:00.000Z", Date.parse("2026-12-14T00:00:00.000Z"))).toBe("in 30m");
    expect(untilRetry("2026-12-14T00:00:00.000Z", Date.parse("2026-12-14T00:00:00.000Z"))).toBe("due");
  });
});
