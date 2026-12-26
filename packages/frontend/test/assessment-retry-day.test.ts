// spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable"
import { describe, expect, it } from "vitest";
import { untilRetry } from "../src/screens/admin/retryTime.ts";

const nowMs = Date.parse("2026-12-26T00:00:00.000Z");

describe("assessment retry day", () => {
  it("counts down to a retry on a day that exists, leap day included", () => {
    expect(untilRetry("2026-12-26T00:30:00.000Z", nowMs)).toBe("in 30m");
    expect(untilRetry("2024-02-29T00:00:00.000Z", Date.parse("2024-02-28T00:00:00.000Z"))).toBe("in 1d");
    expect(untilRetry("2026-12-25T00:00:00.000Z", nowMs)).toBe("due");
  });

  it("reads unknown for a retry on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(untilRetry(iso, nowMs)).toBe("unknown");
    }
  });
});
